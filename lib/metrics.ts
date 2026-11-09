import { createHash } from "node:crypto";

export const METRIC_FIELDS = [
  "view_count",
  "impression_count",
  "like_count",
  "comment_count",
  "share_count",
  "favorite_count",
  "follower_gain",
  "watch_time",
  "completion_rate",
] as const;

export type MetricField = (typeof METRIC_FIELDS)[number];

export type MetricMap = Record<MetricField, number | null>;

export type Availability = Record<MetricField, "provided" | "missing">;

export const METRIC_LABEL: Record<MetricField, string> = {
  view_count: "播放量",
  impression_count: "曝光",
  like_count: "点赞",
  comment_count: "评论",
  share_count: "分享",
  favorite_count: "收藏",
  follower_gain: "涨粉",
  watch_time: "平均观看时长（秒）",
  completion_rate: "完播率（%）",
};

const MISSING_TOKENS = new Set([
  "",
  "-",
  "—",
  "--",
  "n/a",
  "na",
  "null",
  "none",
  "无",
  "未提供",
  "暂无",
]);

export type ParsedCell =
  | { ok: true; value: number | null; availability: "provided" | "missing"; raw: string }
  | { ok: false; code: "METRIC_INVALID" | "METRIC_OUT_OF_RANGE"; message: string; raw: string };

export function emptyMetricMap(): MetricMap {
  return {
    view_count: null,
    impression_count: null,
    like_count: null,
    comment_count: null,
    share_count: null,
    favorite_count: null,
    follower_gain: null,
    watch_time: null,
    completion_rate: null,
  };
}

export function emptyAvailability(): Availability {
  return {
    view_count: "missing",
    impression_count: "missing",
    like_count: "missing",
    comment_count: "missing",
    share_count: "missing",
    favorite_count: "missing",
    follower_gain: "missing",
    watch_time: "missing",
    completion_rate: "missing",
  };
}

export function parseMetricCell(rawInput: string, field: MetricField): ParsedCell {
  const raw = rawInput.trim();
  if (MISSING_TOKENS.has(raw.toLowerCase())) {
    return { ok: true, value: null, availability: "missing", raw };
  }
  let text = raw.replace(/,/g, "").replace(/，/g, "").replace(/\s+/g, "");
  let percent = false;
  if (text.endsWith("%")) {
    percent = true;
    text = text.slice(0, -1);
  }
  if (!/^[+-]?\d+(\.\d+)?$/.test(text)) {
    return { ok: false, code: "METRIC_INVALID", message: `${METRIC_LABEL[field]}不是有效数字`, raw };
  }
  const value = Number(text);
  if (!Number.isFinite(value)) {
    return { ok: false, code: "METRIC_INVALID", message: `${METRIC_LABEL[field]}不是有效数字`, raw };
  }
  if (field === "completion_rate") {
    if (percent && (value < 0 || value > 100)) {
      return { ok: false, code: "METRIC_OUT_OF_RANGE", message: "完播率需在 0 到 100 之间", raw };
    }
    if (!percent && (value < 0 || value > 100)) {
      return { ok: false, code: "METRIC_OUT_OF_RANGE", message: "完播率需在 0 到 100 之间", raw };
    }
  } else if (field === "follower_gain") {
    if (value < -1_000_000_000 || value > 1_000_000_000) {
      return { ok: false, code: "METRIC_OUT_OF_RANGE", message: "涨粉数值异常", raw };
    }
  } else if (value < 0) {
    return { ok: false, code: "METRIC_OUT_OF_RANGE", message: `${METRIC_LABEL[field]}不能为负`, raw };
  } else if (value > 1_000_000_000_000) {
    return { ok: false, code: "METRIC_OUT_OF_RANGE", message: `${METRIC_LABEL[field]}数值异常`, raw };
  }
  return { ok: true, value, availability: "provided", raw };
}

export function hasProvidedMetric(availability: Availability): boolean {
  return METRIC_FIELDS.some((field) => availability[field] === "provided");
}

export function metricIdempotencyKey(
  publicationId: string,
  source: string,
  metricAsOf: Date,
  metrics: MetricMap,
): string {
  const canonical = METRIC_FIELDS.map((field) => {
    const value = metrics[field];
    return `${field}:${value === null ? "null" : value}`;
  }).join("|");
  return createHash("sha256")
    .update(`${publicationId}|${source}|${metricAsOf.toISOString()}|${canonical}`)
    .digest("hex");
}

export function readMetricMap(value: unknown): MetricMap {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const metrics = emptyMetricMap();
  for (const field of METRIC_FIELDS) {
    const cell = source[field];
    metrics[field] = typeof cell === "number" && Number.isFinite(cell) ? cell : null;
  }
  return metrics;
}

export function formatMetric(value: number | null | undefined, field?: MetricField): string {
  if (value === null || value === undefined) return "未提供";
  const text = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(value);
  if (field === "completion_rate") return `${text}%`;
  if (field === "watch_time") return `${text} 秒`;
  return text;
}
