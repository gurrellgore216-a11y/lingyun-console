import { feishuValueToText } from "@/lib/feishu/values";

const OPEN_BASE = () => (process.env.FEISHU_OPEN_BASE_URL || "https://open.feishu.cn").replace(/\/$/, "");

export class FeishuError extends Error {
  constructor(message: string) {
    super(message);
  }
}

type TokenCache = { key: string; token: string; expiresAt: number };
let tokenCache: TokenCache | null = null;

export type FeishuBase = { appToken: string; name: string };
export type FeishuTable = { tableId: string; name: string };
export type FeishuSheet = {
  headers: string[];
  rows: { rowNo: number; cells: Record<string, string> }[];
  truncated: boolean;
};

async function feishuFetch(token: string | null, path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  if (token) headers.set("authorization", `Bearer ${token}`);
  const response = await fetch(`${OPEN_BASE()}${path}`, { ...init, headers });
  const text = await response.text();
  let body: Record<string, unknown> = {};
  if (text) {
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new FeishuError(`飞书返回了无法解析的内容（HTTP ${response.status}）`);
    }
  }
  const code = typeof body.code === "number" ? body.code : response.ok ? 0 : response.status;
  if (!response.ok || code !== 0) {
    const msg = typeof body.msg === "string" ? body.msg : `HTTP ${response.status}`;
    throw new FeishuError(explainFeishuError(code, msg));
  }
  return body;
}

function explainFeishuError(code: number, msg: string): string {
  if (code === 99991663 || code === 99991661 || /app_id|app_secret|invalid/i.test(msg)) {
    return `飞书凭证无效：${msg}`;
  }
  if (code === 99991672 || /scope|permission|forbidden/i.test(msg)) {
    return `应用还没有读取多维表格的权限：${msg}。请在开放平台开通「查看多维表格」和「查看云空间文件」，并把应用加为 Base 的协作者。`;
  }
  return `飞书接口失败（${code}）：${msg}`;
}

export async function getTenantToken(appId: string, appSecret: string): Promise<string> {
  const cacheKey = `${appId}:${appSecret.slice(0, 6)}`;
  if (tokenCache && tokenCache.key === cacheKey && tokenCache.expiresAt > Date.now() + 60_000) {
    return tokenCache.token;
  }
  const body = await feishuFetch(null, "/open-apis/auth/v3/tenant_access_token/internal", {
    method: "POST",
    body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
  });
  const token = typeof body.tenant_access_token === "string" ? body.tenant_access_token : "";
  if (!token) throw new FeishuError("飞书没有返回访问令牌");
  const expire = typeof body.expire === "number" ? body.expire : 7200;
  tokenCache = { key: cacheKey, token, expiresAt: Date.now() + expire * 1000 };
  return token;
}

export function clearTenantTokenCache() {
  tokenCache = null;
}

export async function testFeishuCredentials(appId: string, appSecret: string): Promise<void> {
  clearTenantTokenCache();
  await getTenantToken(appId, appSecret);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function readToken(record: Record<string, unknown>): string {
  for (const key of ["docs_token", "token", "app_token", "file_token"]) {
    if (typeof record[key] === "string" && record[key]) return record[key] as string;
  }
  return "";
}

function readName(record: Record<string, unknown>): string {
  for (const key of ["title", "name"]) {
    if (typeof record[key] === "string" && record[key]) return record[key] as string;
  }
  return "未命名多维表格";
}

function isBitable(record: Record<string, unknown>): boolean {
  const type = String(record.docs_type ?? record.type ?? record.file_type ?? "bitable").toLowerCase();
  return type === "bitable" || type === "base" || type === "";
}

function collectBases(value: unknown, into: FeishuBase[]) {
  if (Array.isArray(value)) {
    for (const item of value) collectBases(item, into);
    return;
  }
  const record = asRecord(value);
  if (!record) return;
  const token = readToken(record);
  if (token && isBitable(record)) {
    into.push({ appToken: token, name: readName(record) });
  }
  for (const key of ["docs_entities", "files", "items", "entities", "data"]) {
    if (key in record) collectBases(record[key], into);
  }
}

export async function listVisibleBases(token: string): Promise<FeishuBase[]> {
  const found: FeishuBase[] = [];
  const errors: string[] = [];
  const attempt = async (run: () => Promise<unknown>) => {
    try {
      collectBases(await run(), found);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "读取失败");
    }
  };
  await attempt(async () => {
    const root = await feishuFetch(token, "/open-apis/drive/explorer/v2/root_folder/meta");
    const data = asRecord(root.data) ?? root;
    const folder = typeof data.token === "string" ? data.token : "";
    if (!folder) throw new FeishuError("飞书没有返回云空间根目录");
    return feishuFetch(token, `/open-apis/drive/v1/files?folder_token=${encodeURIComponent(folder)}&page_size=200`);
  });
  await attempt(() => feishuFetch(token, "/open-apis/drive/v1/files?page_size=200"));
  await attempt(() =>
    feishuFetch(token, "/open-apis/suite/docs-api/search/object", {
      method: "POST",
      body: JSON.stringify({ search_key: "表", count: 50, offset: 0, docs_types: ["bitable"] }),
    }),
  );
  if (found.length === 0 && errors.length > 0) throw new FeishuError(errors[0]);
  const unique = new Map<string, FeishuBase>();
  for (const base of found) unique.set(base.appToken, base);
  return [...unique.values()];
}

export async function listBaseTables(token: string, appToken: string): Promise<FeishuTable[]> {
  const body = await feishuFetch(
    token,
    `/open-apis/bitable/v1/apps/${encodeURIComponent(appToken)}/tables?page_size=100`,
  );
  const data = asRecord(body.data);
  const items = Array.isArray(data?.items) ? data.items : [];
  return items.flatMap((item) => {
    const record = asRecord(item);
    if (!record || typeof record.table_id !== "string") return [];
    return [{ tableId: record.table_id, name: typeof record.name === "string" ? record.name : "未命名表" }];
  });
}

const RECORD_CAP = 2000;

export async function readBitable(token: string, appToken: string, tableId: string): Promise<FeishuSheet> {
  const fieldBody = await feishuFetch(
    token,
    `/open-apis/bitable/v1/apps/${encodeURIComponent(appToken)}/tables/${encodeURIComponent(tableId)}/fields?page_size=100`,
  );
  const fieldData = asRecord(fieldBody.data);
  const fieldItems = Array.isArray(fieldData?.items) ? fieldData.items : [];
  const fields = fieldItems.flatMap((item) => {
    const record = asRecord(item);
    if (!record || typeof record.field_name !== "string") return [];
    return [{ name: record.field_name, uiType: typeof record.ui_type === "string" ? record.ui_type : "" }];
  });
  const headers = fields.map((field) => field.name);
  const typeByName = new Map(fields.map((field) => [field.name, field.uiType]));
  const rows: FeishuSheet["rows"] = [];
  let pageToken = "";
  let truncated = false;
  while (rows.length < RECORD_CAP) {
    const query = new URLSearchParams({ page_size: "500" });
    if (pageToken) query.set("page_token", pageToken);
    const body = await feishuFetch(
      token,
      `/open-apis/bitable/v1/apps/${encodeURIComponent(appToken)}/tables/${encodeURIComponent(tableId)}/records?${query}`,
    );
    const data = asRecord(body.data);
    const items = Array.isArray(data?.items) ? data.items : [];
    for (const item of items) {
      if (rows.length >= RECORD_CAP) {
        truncated = true;
        break;
      }
      const record = asRecord(item);
      const rawFields = asRecord(record?.fields) ?? {};
      const cells: Record<string, string> = {};
      for (const header of headers) {
        cells[header] = feishuValueToText(rawFields[header], typeByName.get(header));
      }
      rows.push({ rowNo: rows.length + 2, cells });
    }
    const hasMore = data?.has_more === true;
    pageToken = typeof data?.page_token === "string" ? data.page_token : "";
    if (!hasMore || !pageToken) break;
    if (rows.length >= RECORD_CAP) truncated = true;
  }
  return { headers, rows, truncated };
}
