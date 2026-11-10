/**
 * 飞书连接的「打通标准」与错误解析。
 *
 * 这里只放纯函数和常量，不调 API、不读数据库，方便单测。
 * 真实探测在 lib/feishu/settings.ts 的 runFeishuDiagnostics()。
 *
 * 关键：飞书的「云空间权限」和「多维表格权限」是两组独立权限。
 * 能列出 Base 不代表能列出里面的数据表，两者必须分别验证。
 */

type FeishuBase = { appToken: string; name: string };

/** 连接体检等级：从「没填凭证」到「能读记录」。 */
export type FeishuLevel =
  | "unconfigured"
  | "invalid_credentials"
  | "scope_missing"
  | "table_scope_missing"
  | "record_scope_missing"
  | "no_bases"
  | "no_tables"
  | "connected"
  | "error";

export const FEISHU_LEVEL_LABEL: Record<FeishuLevel, string> = {
  unconfigured: "未配置",
  invalid_credentials: "凭证无效",
  scope_missing: "云空间权限未开通（列不出 Base）",
  table_scope_missing: "能看到 Base · 多维表格权限未开通",
  record_scope_missing: "能读表 · 记录权限未开通",
  no_bases: "权限有效 · 还没看到多维表格",
  no_tables: "能看到 Base · 里面没有数据表",
  connected: "已打通（只读）",
  error: "连接异常",
};

/**
 * 打通标准：五关逐层递进。
 * 飞书把权限分成两组，所以 L2 与 L3 分别验「列 Base」和「列数据表」。
 */
export const FEISHU_GATES = [
  {
    id: "credentials",
    label: "L0 凭证",
    criteria: "App ID / App Secret 已保存（Secret 加密入库）",
    fix: "在左侧填 App ID 和 App Secret，点「保存并测试连接」。",
  },
  {
    id: "token",
    label: "L1 应用身份",
    criteria: "能用凭证换到 tenant_access_token，不需要个人 OAuth",
    fix: "检查 App ID / App Secret 是否复制完整、是否被重置。",
  },
  {
    id: "scopes",
    label: "L2 云空间权限",
    criteria: "能列出应用可见的 Base（drive 只读权限已开通并发布生效）",
    fix: "开通 drive 只读权限，创建版本并发布；管理员审批通过后再测。",
  },
  {
    id: "resources",
    label: "L3 多维表格权限",
    criteria: "能列出所选 Base 里的数据表（bitable/base 只读权限 + 应用是 Base 协作者）",
    fix: "开通 bitable 只读权限并发布版本，再把应用加为目标 Base 的协作者。",
  },
  {
    id: "records",
    label: "L4 记录可读",
    criteria: "能读到字段和记录，并手动生成一次导入批次",
    fix: "点「运行完整体检」实测读记录；再选表 + 选账号点「导入到该账号」。",
  },
] as const;

export type GateId = (typeof FEISHU_GATES)[number]["id"];

export type FeishuCheck = {
  id: GateId;
  label: string;
  criteria: string;
  state: "pass" | "fail" | "skip";
  detail: string;
  fix?: string;
};

/** 工作台建议的只读最小权限集。写权限一律不申请。 */
export const RECOMMENDED_SCOPES = [
  {
    id: "drive:drive:readonly",
    name: "查看云空间文件（只读）",
    why: "L2 列出应用可见的 Base；部分飞书报错写作 drive:drive.readonly",
    required: true,
  },
  {
    id: "bitable:app:readonly",
    name: "查看、评论和导出多维表格（只读）",
    why: "L3 列出数据表、读字段；也可按飞书提示开 base:table:read",
    required: true,
  },
  {
    id: "base:table:read",
    name: "读取多维表格数据表",
    why: "新版列数据表接口提示的替代权限码，与上一条二选一",
    required: false,
  },
  {
    id: "space:document:retrieve",
    name: "获取云文档内容（只读）",
    why: "搜索兜底列举 Base；若已开 drive 只读可不申请",
    required: false,
  },
  {
    id: "base:record:retrieve",
    name: "读取多维表格记录",
    why: "L4 读记录；新版记录接口若提示缺失再补开",
    required: false,
  },
] as const;

/** 权限开通后的固定动作，缺一步都不会生效。 */
export const PERMISSION_STEPS = [
  "开放平台 → 应用 → 权限管理：按体检卡里飞书点名的权限码搜索并开通（任选一个即可），只开只读权限。",
  "看权限管理页顶部状态条：显示「当前修改均已发布」就说明已生效，不用再创建版本；若显示待发布或改动未生效，才去左侧「应用发布 → 版本管理与发布」创建版本、提交发布、等管理员审批。以本页实测体检为准，不看绿标猜。",
  "打开要读的多维表格 → 「…」→ 添加文档应用 / 协作者：把该应用加进去，只给查看权限。云空间列不到的共享 Base 可用 app_token 直达。",
  "回到本页点「重新测试连接」或「运行完整体检」，确认体检卡里的失败关变绿。",
] as const;

export type ScopeAdvice = {
  scopes: string[];
  applyUrl: string | null;
};

/** 从飞书 99991672 的报错里抠出缺哪些权限、以及一键申请链接。 */
export function parseScopeError(message: string): ScopeAdvice {
  const scopes = new Set<string>();
  for (const match of message.matchAll(/\[([^\]]*:[^\]]*)\]/g)) {
    for (const part of match[1].split(/[\s,，、]+/)) {
      const value = part.trim().replace(/^['"]|['"]$/g, "");
      if (/^[a-z][a-z0-9._-]*:[a-z0-9:._-]+$/i.test(value)) scopes.add(value);
    }
  }
  const urlMatch = message.match(/https:\/\/open\.feishu\.cn\/app\/[^\s，。；;）)"']+/);
  return { scopes: [...scopes], applyUrl: urlMatch?.[0] ?? null };
}

/** 飞书没给申请链接时，按报错里的 scope 自己拼一个。 */
export function buildApplyUrl(appId: string, scopes: string[]): string {
  const base = `https://open.feishu.cn/app/${encodeURIComponent(appId)}/auth`;
  return `${base}?q=${encodeURIComponent(scopes.join(","))}&op_from=openapi&token_type=tenant`;
}

export function isScopeError(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error ?? "");
  const code = (error as { code?: number } | null)?.code;
  return (
    code === 99991672 ||
    /99991672|Access denied|One of the following scopes/i.test(text)
  );
}

/**
 * 体检分级：把「凭证有效」「能列 Base」「能读表」「能读记录」彻底分开。
 * 旧版只看 token、后来只看列 Base，都会让页面显示绿色却导不进数据。
 */
export function classifyFeishuLevel(input: {
  configured: boolean;
  tokenOk: boolean;
  scopeError?: boolean;
  basesCount?: number;
  tableScopeError?: boolean;
  tablesCount?: number | null;
  recordScopeError?: boolean;
  otherError?: boolean;
}): FeishuLevel {
  if (!input.configured) return "unconfigured";
  if (!input.tokenOk) return "invalid_credentials";
  if (input.otherError) return "error";
  if (input.scopeError) return "scope_missing";
  if (!input.basesCount) return "no_bases";
  if (input.tableScopeError) return "table_scope_missing";
  if (input.tablesCount === 0) return "no_tables";
  if (input.tablesCount == null) return "error";
  if (input.recordScopeError) return "record_scope_missing";
  return "connected";
}

/** 按等级生成五关结果，页面直接渲染，不自己拼状态。 */
export function buildChecks(
  level: FeishuLevel,
  options: { detail?: string; basesCount?: number; tableCount?: number; deep?: boolean } = {},
): FeishuCheck[] {
  const detail = options.detail?.trim() || "这一步没通过。";
  const checks: FeishuCheck[] = FEISHU_GATES.map((gate) => ({
    ...gate,
    state: "skip",
    detail: "上一关未通过，本关不检测。",
  }));
  const set = (id: GateId, state: FeishuCheck["state"], text: string) => {
    const index = checks.findIndex((check) => check.id === id);
    if (index >= 0) checks[index] = { ...checks[index], state, detail: text };
  };
  const pass = (id: GateId, text = "通过。") => set(id, "pass", text);

  switch (level) {
    case "unconfigured":
      set("credentials", "fail", detail);
      break;
    case "invalid_credentials":
      pass("credentials");
      set("token", "fail", detail);
      break;
    case "scope_missing":
      pass("credentials");
      pass("token");
      set("scopes", "fail", detail);
      break;
    case "no_bases":
      pass("credentials");
      pass("token");
      pass("scopes", `云空间接口没报权限错，可见 0 个 Base。`);
      set("resources", "fail", "接口没报权限错误，但一个 Base 都看不到：应用还没被加为 Base 协作者。");
      break;
    case "table_scope_missing":
      pass("credentials");
      pass("token");
      pass("scopes", `云空间权限已生效，可见 ${options.basesCount ?? 0} 个 Base。`);
      set("resources", "fail", detail);
      break;
    case "no_tables":
      pass("credentials");
      pass("token");
      pass("scopes", `可见 ${options.basesCount ?? 0} 个 Base。`);
      set("resources", "fail", detail || "目标 Base 里没有数据表，或应用没有表级权限。");
      break;
    case "record_scope_missing":
      pass("credentials");
      pass("token");
      pass("scopes");
      pass("resources", `可见 ${options.basesCount ?? 0} 个 Base、${options.tableCount ?? 0} 张数据表。`);
      set("records", "fail", detail);
      break;
    case "connected":
      pass("credentials");
      pass("token");
      pass("scopes");
      pass("resources", `可见 ${options.basesCount ?? 0} 个 Base、${options.tableCount ?? 0} 张数据表。`);
      if (options.deep) pass("records", "字段和记录都能读，可以手动导入。");
      else set("records", "skip", "字段与记录未实测；点「运行完整体检」验证，或选表直接导入。");
      break;
    case "error":
      pass("credentials");
      pass("token");
      set("scopes", "fail", detail);
      break;
  }
  return checks;
}

export type FeishuDiagnostics = {
  level: FeishuLevel;
  checks: FeishuCheck[];
  /** 飞书报错里点名缺的权限；没有报错时为空。 */
  missingScopes: string[];
  applyUrl: string | null;
  rawError: string;
  appId: string | null;
  bases: FeishuBase[];
  tableCount: number | null;
  /** 当前体检探测的 Base，页面据此显示「正在验哪个 Base」。 */
  probedBase: string | null;
  checkedAt: string;
};
