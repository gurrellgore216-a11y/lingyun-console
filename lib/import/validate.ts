import { shanghaiYmd, parseDateTimeInput } from "@/lib/dates";
import {
  emptyAvailability,
  emptyMetricMap,
  hasProvidedMetric,
  METRIC_FIELDS,
  parseMetricCell,
  type Availability,
  type MetricField,
  type MetricMap,
} from "@/lib/metrics";
import { parsePlatform, type PlatformCode } from "@/lib/platforms";
import { buildDedupeKey, normalizePostUrl } from "@/lib/urls";
import type { FieldMapping } from "@/lib/import/fields";

export type AccountRef = {
  id: string;
  platform: PlatformCode;
  platformUid: string | null;
  displayName: string;
  groupName: string;
  groupId: string;
};

export type ImportIssue = { code: string; message: string };

export type NormalizedImportRow = {
  accountId: string;
  platform: PlatformCode;
  title: string;
  body: string;
  contentType: string;
  externalKey: string | null;
  publishedAt: string;
  postUrl: string | null;
  normalizedUrl: string | null;
  platformPostId: string | null;
  dedupeKey: string;
  metrics: MetricMap | null;
  availability: Availability | null;
  rawMetrics: Record<string, string>;
  metricAsOf: string | null;
  metricSource: string | null;
};

export type ValidatedImportRow = {
  rowNo: number;
  raw: Record<string, string>;
  status: "ready" | "duplicate" | "invalid";
  errors: ImportIssue[];
  notices: string[];
  normalized: NormalizedImportRow | null;
};

function pick(row: Record<string, string>, mapping: FieldMapping, key: string): string {
  const header = mapping[key];
  if (!header) return "";
  return (row[header] ?? "").trim();
}

function resolveAccount(
  accounts: AccountRef[],
  input: {
    groupName: string;
    platform: PlatformCode | null;
    platformText: string;
    platformUid: string;
    accountName: string;
    defaultAccountId: string | null;
  },
): { account: AccountRef | null; errors: ImportIssue[] } {
  const errors: ImportIssue[] = [];
  if (input.platformText && !input.platform) {
    errors.push({ code: "PLATFORM_UNKNOWN", message: "无法识别平台" });
    return { account: null, errors };
  }

  const identifiers = Boolean(input.platformUid || input.accountName || input.groupName || input.platform);
  if (!identifiers && input.defaultAccountId) {
    const fallback = accounts.find((account) => account.id === input.defaultAccountId) ?? null;
    if (!fallback) errors.push({ code: "ACCOUNT_UNKNOWN", message: "默认账号不存在" });
    return { account: fallback, errors };
  }

  let current = accounts.slice();
  if (input.groupName) {
    current = current.filter((account) => account.groupName === input.groupName);
    if (current.length === 0) {
      errors.push({ code: "ACCOUNT_UNKNOWN", message: "账号组下没有可匹配的账号" });
      return { account: null, errors };
    }
  }
  if (input.platform) {
    current = current.filter((account) => account.platform === input.platform);
  }
  if (input.platformUid) {
    const byUid = current.filter((account) => account.platformUid === input.platformUid);
    if (byUid.length === 0) {
      errors.push({ code: "ACCOUNT_UNKNOWN", message: "平台账号 ID 对不上任何账号" });
      return { account: null, errors };
    }
    if (byUid.length > 1) {
      errors.push({ code: "ACCOUNT_AMBIGUOUS", message: "平台账号 ID 匹配到多条，不能自动分配" });
      return { account: null, errors };
    }
    if (input.accountName && byUid[0].displayName !== input.accountName) {
      errors.push({ code: "ACCOUNT_CONFLICT", message: "账号名称与平台账号 ID 不一致" });
      return { account: null, errors };
    }
    current = byUid;
  } else if (input.accountName) {
    current = current.filter((account) => account.displayName === input.accountName);
  }

  if (!input.platform && !input.platformUid && !input.accountName) {
    if (input.defaultAccountId) {
      const fallback = accounts.find((account) => account.id === input.defaultAccountId) ?? null;
      if (!fallback) {
        errors.push({ code: "ACCOUNT_UNKNOWN", message: "默认账号不存在" });
        return { account: null, errors };
      }
      if (input.groupName && fallback.groupName !== input.groupName) {
        errors.push({ code: "GROUP_MISMATCH", message: "默认账号不属于所填账号组" });
        return { account: null, errors };
      }
      return { account: fallback, errors };
    }
    errors.push({ code: "ACCOUNT_UNKNOWN", message: "账号身份不明，未写入任何账号" });
    return { account: null, errors };
  }

  if (current.length === 1) return { account: current[0], errors };
  if (current.length === 0) {
    errors.push({ code: "ACCOUNT_UNKNOWN", message: "账号身份不明，未写入任何账号" });
    return { account: null, errors };
  }
  errors.push({ code: "ACCOUNT_AMBIGUOUS", message: "匹配到多个账号，不能自动分配" });
  return { account: null, errors };
}

export function validateRows(args: {
  rows: { rowNo: number; cells: Record<string, string> }[];
  mapping: FieldMapping;
  defaultAccountId: string | null;
  accounts: AccountRef[];
  existingDedupeKeys: Set<string>;
  /** 所选账号覆盖行内账号。行内名称只作提示，不拦导入。 */
  forceAccount?: boolean;
  metricSourceDefault?: string;
  /** 有指标但缺统计日期时，用发布时间作为快照日期；单元测试不传以保持严格语义。 */
  fallbackMetricDateToPublished?: boolean;
}): ValidatedImportRow[] {
  const seen = new Set(args.existingDedupeKeys);
  return args.rows.map((row) => {
    const errors: ImportIssue[] = [];
    const notices: string[] = [];
    const platformText = pick(row.cells, args.mapping, "platform");
    const platform = platformText ? parsePlatform(platformText) : null;
    let account: AccountRef | null = null;
    if (args.forceAccount) {
      account = args.accounts.find((item) => item.id === args.defaultAccountId) ?? null;
      if (!account) {
        errors.push({ code: "ACCOUNT_UNKNOWN", message: "所选账号不存在" });
      } else {
        const named = pick(row.cells, args.mapping, "account_name");
        const uid = pick(row.cells, args.mapping, "platform_uid");
        if (named && named !== account.displayName) {
          notices.push(`行内账号「${named}」与所选账号不一致，已写入「${account.displayName}」`);
        }
        if (uid && account.platformUid && uid !== account.platformUid) {
          notices.push("行内平台账号 ID 与所选账号不一致，已写入所选账号");
        }
        if (platform && platform !== account.platform) {
          notices.push("行内平台与所选账号不一致，已写入所选账号");
        }
      }
    } else {
      const resolved = resolveAccount(args.accounts, {
        groupName: pick(row.cells, args.mapping, "group_name"),
        platform,
        platformText,
        platformUid: pick(row.cells, args.mapping, "platform_uid"),
        accountName: pick(row.cells, args.mapping, "account_name"),
        defaultAccountId: args.defaultAccountId,
      });
      errors.push(...resolved.errors);
      account = resolved.account;
    }

    const title = pick(row.cells, args.mapping, "title");
    if (!title) errors.push({ code: "TITLE_MISSING", message: "缺少标题" });
    if (title.length > 200) errors.push({ code: "TITLE_MISSING", message: "标题超过 200 字" });

    const publishedRaw = pick(row.cells, args.mapping, "published_at");
    const publishedAt = parseDateTimeInput(publishedRaw);
    if (!publishedAt) {
      errors.push({ code: "PUBLISHED_AT_INVALID", message: "发布时间无法解析" });
    }

    const metrics = emptyMetricMap();
    const availability = emptyAvailability();
    const rawMetrics: Record<string, string> = {};
    for (const field of METRIC_FIELDS) {
      const raw = pick(row.cells, args.mapping, field);
      rawMetrics[field] = raw;
      if (!args.mapping[field]) continue;
      const parsed = parseMetricCell(raw, field as MetricField);
      if (!parsed.ok) {
        errors.push({ code: parsed.code, message: parsed.message });
        continue;
      }
      metrics[field] = parsed.value;
      availability[field] = parsed.availability;
    }
    const metricDateRaw = pick(row.cells, args.mapping, "metric_as_of");
    let metricAsOf = metricDateRaw ? parseDateTimeInput(metricDateRaw) : null;
    if (metricDateRaw && !metricAsOf) {
      errors.push({ code: "METRIC_TIME_MISSING", message: "数据统计日期无法解析" });
    }
    if (hasProvidedMetric(availability) && !metricAsOf) {
      if (args.fallbackMetricDateToPublished && publishedAt) {
        metricAsOf = publishedAt;
        notices.push("未单独填统计日期，本次指标按发布时间作为快照日期");
      } else {
        errors.push({ code: "METRIC_TIME_MISSING", message: "已填写指标，但数据统计日期不明确" });
      }
    }

    if (errors.length || !account || !publishedAt) {
      return {
        rowNo: row.rowNo,
        raw: row.cells,
        status: "invalid",
        errors,
        notices,
        normalized: null,
      };
    }

    const postUrl = pick(row.cells, args.mapping, "post_url") || null;
    const platformPostId = pick(row.cells, args.mapping, "platform_post_id") || null;
    const normalizedUrl = postUrl ? normalizePostUrl(postUrl) : null;
    const dedupeKey = buildDedupeKey({
      accountId: account.id,
      platformPostId,
      normalizedUrl,
      title,
      publishedDay: shanghaiYmd(publishedAt),
    });
    const duplicate = seen.has(dedupeKey);
    if (!duplicate) seen.add(dedupeKey);
    const keepMetrics = hasProvidedMetric(availability);
    const normalized: NormalizedImportRow = {
      accountId: account.id,
      platform: account.platform,
      title,
      body: pick(row.cells, args.mapping, "body"),
      contentType: pick(row.cells, args.mapping, "content_type") || "视频",
      externalKey: pick(row.cells, args.mapping, "content_key") || null,
      publishedAt: publishedAt.toISOString(),
      postUrl,
      normalizedUrl,
      platformPostId,
      dedupeKey,
      metrics: keepMetrics ? metrics : null,
      availability: keepMetrics ? availability : null,
      rawMetrics,
      metricAsOf: keepMetrics && metricAsOf ? metricAsOf.toISOString() : null,
      metricSource:
        pick(row.cells, args.mapping, "metric_source") ||
        (keepMetrics ? args.metricSourceDefault || "导入" : null),
    };
    return {
      rowNo: row.rowNo,
      raw: row.cells,
      status: duplicate ? "duplicate" : "ready",
      errors: [],
      notices,
      normalized,
    };
  });
}
