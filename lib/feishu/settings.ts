import { prisma } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/secret-box";
import {
  FeishuError,
  clearTenantTokenCache,
  getTenantToken,
  listBaseTables,
  listVisibleBases,
  listVisibleBasesDetailed,
  probeBitable,
  readBitable,
  testFeishuCredentials,
  type FeishuBase,
  type FeishuSheet,
  type FeishuTable,
} from "@/lib/feishu/client";
import {
  RECOMMENDED_SCOPES,
  buildApplyUrl,
  buildChecks,
  classifyFeishuLevel,
  isScopeError,
  type FeishuDiagnostics,
  type FeishuLevel,
} from "@/lib/feishu/diagnostics";
import { mergeRegisteredBases } from "@/lib/feishu/known-bases";

const PROVIDER = "feishu";

const KNOWN_LEVELS: FeishuLevel[] = [
  "unconfigured",
  "invalid_credentials",
  "scope_missing",
  "table_scope_missing",
  "record_scope_missing",
  "no_bases",
  "no_tables",
  "connected",
  "error",
];

function toLevel(value: string | null | undefined): FeishuLevel {
  return KNOWN_LEVELS.includes(value as FeishuLevel) ? (value as FeishuLevel) : "unconfigured";
}

export type FeishuStatus = {
  configured: boolean;
  connected: boolean;
  appId: string | null;
  /** 上次测试写进库的结论，不等于当前实际能力。判定请用 runFeishuDiagnostics()。 */
  status: FeishuLevel;
  level: FeishuLevel;
  lastError: string | null;
  lastCheckedAt: string | null;
};

async function readStored(): Promise<{ appId: string; appSecret: string } | null> {
  const row = await prisma.integrationSetting.findUnique({ where: { provider: PROVIDER } });
  if (row) {
    return { appId: row.appId, appSecret: decryptSecret(row.secretCipher) };
  }
  const appId = process.env.FEISHU_APP_ID?.trim();
  const appSecret = process.env.FEISHU_APP_SECRET?.trim();
  if (appId && appSecret) return { appId, appSecret };
  return null;
}

export async function getFeishuStatus(): Promise<FeishuStatus> {
  const row = await prisma.integrationSetting.findUnique({ where: { provider: PROVIDER } });
  if (!row) {
    const fromEnv = Boolean(process.env.FEISHU_APP_ID?.trim() && process.env.FEISHU_APP_SECRET?.trim());
    return {
      configured: fromEnv,
      connected: false,
      appId: process.env.FEISHU_APP_ID?.trim() || null,
      status: "unconfigured",
      level: "unconfigured",
      lastError: fromEnv ? "环境变量里有凭证，但还没有测试连接。" : null,
      lastCheckedAt: null,
    };
  }
  const level = toLevel(row.status);
  return {
    configured: true,
    // 旧版本只看 token 就写 connected；这里保留字段，但页面一律以实时体检为准。
    connected: level === "connected",
    appId: row.appId,
    status: level,
    level,
    lastError: row.lastError,
    lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
  };
}

function emptyDiagnostics(level: FeishuLevel, detail: string, appId: string | null, rawError = ""): FeishuDiagnostics {
  return {
    level,
    checks: buildChecks(level, { detail }),
    missingScopes: [],
    applyUrl: null,
    rawError,
    appId,
    bases: [],
    tableCount: null,
    probedBase: null,
    checkedAt: new Date().toISOString(),
  };
}

function asFeishuError(error: unknown): FeishuError {
  return error instanceof FeishuError ? error : new FeishuError(error instanceof Error ? error.message : String(error));
}

/**
 * 实时连接体检：逐关打飞书 API，不盲信数据库里的 connected。
 *
 * 飞书的「云空间权限」和「多维表格权限」是两组独立权限：
 * 能列出 Base 不代表能列出里面的数据表。所以默认就验到列数据表，
 * deep=true 时再读字段 + 1 行记录。
 */
export async function runFeishuDiagnostics(
  options: {
    deep?: boolean;
    appToken?: string;
    forceFreshToken?: boolean;
    credentials?: { appId: string; appSecret: string };
  } = {},
): Promise<FeishuDiagnostics> {
  const stored = options.credentials ?? (await readStored());
  if (!stored) {
    return emptyDiagnostics("unconfigured", "还没有保存飞书凭证。", process.env.FEISHU_APP_ID?.trim() || null);
  }
  if (options.forceFreshToken) clearTenantTokenCache();

  let token: string;
  try {
    token = await getTenantToken(stored.appId, stored.appSecret);
  } catch (error) {
    const message = error instanceof Error ? error.message : "换取访问令牌失败";
    if (!options.credentials) {
      await prisma.integrationSetting.updateMany({
        where: { provider: PROVIDER },
        data: { status: "invalid_credentials", lastError: message, lastCheckedAt: new Date() },
      });
    }
    return emptyDiagnostics("invalid_credentials", message, stored.appId, message);
  }

  // listedBases 只算飞书真正列出来的，用于判等级；bases 额外并上已登记的业务库，用于页面选择。
  let listedBases: FeishuBase[] = [];
  let bases: FeishuBase[] = [];
  const baseErrors: FeishuError[] = [];
  try {
    const result = await listVisibleBasesDetailed(token);
    listedBases = result.bases;
    bases = mergeRegisteredBases(result.bases);
    baseErrors.push(...result.errors);
  } catch (error) {
    baseErrors.push(asFeishuError(error));
    bases = mergeRegisteredBases([]);
  }

  // 默认仍探测飞书列举到的第一个 Base；用户点业务库时会带 appToken，探测对象随之切换。
  const probedBase = options.appToken || listedBases[0]?.appToken || bases[0]?.appToken || null;
  let tablesCount: number | null = null;
  let tableError: FeishuError | null = null;
  let recordError: FeishuError | null = null;
  let deepDetail = "";
  if (probedBase) {
    let tables: FeishuTable[] = [];
    try {
      tables = await listBaseTables(token, probedBase);
      tablesCount = tables.length;
    } catch (error) {
      tableError = asFeishuError(error);
    }
    if (options.deep && !tableError && tables.length > 0) {
      try {
        const probe = await probeBitable(token, probedBase, tables[0].tableId);
        deepDetail = `读到 ${probe.fieldCount} 个字段、${probe.sampleRows} 行样例记录。`;
      } catch (error) {
        recordError = asFeishuError(error);
      }
    }
  }

  const scopeErrors = baseErrors.filter(isScopeError);
  const level = classifyFeishuLevel({
    configured: true,
    tokenOk: true,
    scopeError: scopeErrors.length > 0 && listedBases.length === 0,
    basesCount: listedBases.length,
    tableScopeError: tableError ? isScopeError(tableError) : false,
    tablesCount,
    recordScopeError: recordError ? isScopeError(recordError) : false,
    otherError:
      listedBases.length === 0 && scopeErrors.length === 0 && baseErrors.length > 0,
  });

  // 只报「当前卡住那一关」缺的权限码，不把前一关已修好的权限混进来。
  const relevantErrors =
    level === "table_scope_missing"
      ? [tableError].filter((item): item is FeishuError => item !== null)
      : level === "record_scope_missing"
        ? [recordError].filter((item): item is FeishuError => item !== null)
        : level === "scope_missing"
          ? scopeErrors
          : [...baseErrors, tableError, recordError].filter((item): item is FeishuError => item !== null);
  const missingScopes = [...new Set(relevantErrors.flatMap((item) => item.scopes))];
  const applyUrl =
    relevantErrors.find((item) => item.applyUrl)?.applyUrl ??
    (missingScopes.length
      ? buildApplyUrl(stored.appId, missingScopes)
      : level === "scope_missing" || level === "table_scope_missing" || level === "record_scope_missing"
        ? buildApplyUrl(stored.appId, RECOMMENDED_SCOPES.filter((scope) => scope.required).map((scope) => scope.id))
        : null);
  const rawError = [...baseErrors, tableError, recordError]
    .filter((item): item is FeishuError => item !== null)
    .map((item) => item.message)
    .join("\n")
    .slice(0, 2000);

  const detail =
    level === "scope_missing"
      ? `飞书拒绝了列举 Base 的请求（99991672）。缺 ${missingScopes.length || "若干"} 个权限码，且权限必须发布版本后才生效。`
      : level === "table_scope_missing"
        ? `云空间权限已生效，能看到 ${bases.length} 个 Base；但读取其中的数据表被拒（99991672），还缺多维表格只读权限：${missingScopes.join("、") || "见原始报错"}。`
        : level === "record_scope_missing"
          ? `能列出 ${tablesCount ?? 0} 张数据表，但读记录被拒：${missingScopes.join("、") || "见原始报错"}。`
          : level === "no_bases"
            ? "接口没有报权限错误，但应用一个 Base 都看不到：还没把应用加为 Base 协作者。"
            : level === "no_tables"
              ? `能看到 ${bases.length} 个 Base，但当前 Base 里没有数据表，或应用没有表级权限。`
              : rawError || "连接异常。";

  let checks = buildChecks(level, {
    detail,
    basesCount: bases.length,
    tableCount: tablesCount ?? undefined,
    deep: options.deep,
  });
  if (level === "connected" && deepDetail) {
    checks = checks.map((check) =>
      check.id === "records" ? { ...check, state: "pass" as const, detail: deepDetail } : check,
    );
  }
  if (level === "connected" && recordError && !isScopeError(recordError)) {
    const recordErrorText = recordError.message;
    checks = checks.map((check) =>
      check.id === "records" ? { ...check, state: "fail" as const, detail: recordErrorText } : check,
    );
  }

  const diagnostics: FeishuDiagnostics = {
    level,
    checks,
    missingScopes,
    applyUrl,
    rawError,
    appId: stored.appId,
    bases,
    tableCount: tablesCount,
    probedBase,
    checkedAt: new Date().toISOString(),
  };

  // 体检结论回写：飞书后台补开权限后，库里可能还留着上一次的中间态。
  // 页面标题按实时体检显示，但角标、总览和 API 读的是库；不回写就会出现
  //「页面全绿、库里还是失败」。表单提交时由 saveAndTestFeishu 自己落库，别抢写。
  if (!options.credentials) {
    await prisma.integrationSetting.updateMany({
      where: { provider: PROVIDER },
      data: {
        status: level,
        lastError: levelMessage(level, diagnostics),
        lastCheckedAt: new Date(),
      },
    });
  }
  return diagnostics;
}

function levelMessage(level: FeishuLevel, diagnostics: FeishuDiagnostics): string | null {
  if (level === "connected") return null;
  if (level === "scope_missing") return `云空间权限未开通（99991672）：${diagnostics.missingScopes.join(", ") || "见体检卡"}。开通后要发布版本并加为 Base 协作者。`;
  if (level === "table_scope_missing") return `能看到 ${diagnostics.bases.length} 个 Base，但多维表格权限未开通：${diagnostics.missingScopes.join(", ") || "见体检卡"}。开通后要发布版本。`;
  if (level === "record_scope_missing") return `能读表，但记录权限未开通：${diagnostics.missingScopes.join(", ") || "见体检卡"}。`;
  if (level === "no_bases") return "凭证和权限都有效，但应用还没被加为任何 Base 的协作者。";
  if (level === "no_tables") return "能看到 Base，但当前 Base 里没有数据表。";
  if (level === "invalid_credentials") return diagnostics.rawError || "App ID / App Secret 无效。";
  return diagnostics.rawError || "连接异常。";
}

/**
 * 保存凭证 + 重新测试。只有真的能读表才写 connected；
 * 凭证有效但权限没开通写对应的中间等级，不再谎报「已连接」。
 */
export async function saveAndTestFeishu(input: {
  appId: string;
  appSecret: string | null;
  userId: string;
}): Promise<FeishuStatus & { diagnostics: FeishuDiagnostics }> {
  const appId = input.appId.trim();
  if (!appId) throw new FeishuError("请填写 App ID");
  const existing = await prisma.integrationSetting.findUnique({ where: { provider: PROVIDER } });
  const secret =
    input.appSecret?.trim() ||
    (existing ? decryptSecret(existing.secretCipher) : process.env.FEISHU_APP_SECRET?.trim() || "");
  if (!secret) throw new FeishuError("请填写 App Secret");

  // 先验证凭证，无效时保留旧记录但标成 invalid_credentials。
  try {
    await testFeishuCredentials(appId, secret);
  } catch (error) {
    const message = error instanceof Error ? error.message : "凭证验证失败";
    await prisma.integrationSetting.upsert({
      where: { provider: PROVIDER },
      create: {
        provider: PROVIDER,
        appId,
        secretCipher: encryptSecret(secret),
        status: "invalid_credentials",
        lastError: message,
        lastCheckedAt: new Date(),
        createdBy: input.userId,
        sourceType: "manual",
      },
      update: { appId, secretCipher: encryptSecret(secret), status: "invalid_credentials", lastError: message, lastCheckedAt: new Date() },
    });
    throw new FeishuError(message);
  }

  // 用「刚填的凭证」体检，避免先写库再读旧值。
  const diagnostics = await runFeishuDiagnostics({
    forceFreshToken: true,
    credentials: { appId, appSecret: secret },
  });
  await prisma.integrationSetting.upsert({
    where: { provider: PROVIDER },
    create: {
      provider: PROVIDER,
      appId,
      secretCipher: encryptSecret(secret),
      status: diagnostics.level,
      lastError: levelMessage(diagnostics.level, diagnostics),
      lastCheckedAt: new Date(),
      createdBy: input.userId,
      sourceType: "manual",
    },
    update: {
      appId,
      secretCipher: encryptSecret(secret),
      status: diagnostics.level,
      lastError: levelMessage(diagnostics.level, diagnostics),
      lastCheckedAt: new Date(),
    },
  });
  return { ...(await getFeishuStatus()), diagnostics };
}

async function requireCredentials() {
  const stored = await readStored();
  if (!stored) throw new FeishuError("还没有飞书凭证。请先填写 App ID 和 App Secret 并测试连接。");
  const token = await getTenantToken(stored.appId, stored.appSecret);
  return { ...stored, token };
}

export async function loadVisibleBases() {
  const { token } = await requireCredentials();
  return listVisibleBases(token);
}

export async function loadBaseTables(appToken: string): Promise<FeishuTable[]> {
  const { token } = await requireCredentials();
  return listBaseTables(token, appToken);
}

/** 导入批次名以服务端查到的表名为准，不信任前端隐藏域。 */
export async function getFeishuTableName(appToken: string, tableId: string): Promise<string> {
  try {
    const tables = await loadBaseTables(appToken);
    return tables.find((table) => table.tableId === tableId)?.name ?? "";
  } catch {
    return "";
  }
}

export async function loadBitable(appToken: string, tableId: string): Promise<FeishuSheet> {
  const { token } = await requireCredentials();
  return readBitable(token, appToken, tableId);
}
