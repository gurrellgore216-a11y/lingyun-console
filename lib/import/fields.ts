import { METRIC_FIELDS, METRIC_LABEL, type MetricField } from "@/lib/metrics";

export type SystemField = {
  key: string;
  label: string;
  required: boolean;
  metric?: MetricField;
};

export const SYSTEM_FIELDS: SystemField[] = [
  { key: "content_key", label: "内容键", required: false },
  { key: "group_name", label: "账号组", required: false },
  { key: "platform", label: "平台", required: false },
  { key: "account_name", label: "账号名称", required: false },
  { key: "platform_uid", label: "平台账号 ID", required: false },
  { key: "title", label: "标题", required: true },
  { key: "body", label: "文案", required: false },
  { key: "content_type", label: "内容类型", required: false },
  { key: "published_at", label: "发布时间", required: true },
  { key: "post_url", label: "作品链接", required: false },
  { key: "platform_post_id", label: "平台作品 ID", required: false },
  ...METRIC_FIELDS.map((field) => ({
    key: field,
    label: METRIC_LABEL[field],
    required: false,
    metric: field,
  })),
  { key: "metric_as_of", label: "数据统计日期", required: false },
  { key: "metric_source", label: "数据来源", required: false },
];

const ALIASES: Record<string, string[]> = {
  content_key: ["内容键", "内容编号", "内容id", "contentkey", "contentid"],
  group_name: ["账号组", "内容品牌", "品牌", "group", "groupname"],
  platform: ["平台名称", "平台", "platform"],
  account_name: ["账号名称", "账号名", "对标账号", "账号", "displayname", "accountname", "account"],
  platform_uid: ["平台账号id", "平台uid", "账号id", "platformuid", "uid"],
  title: ["发布标题", "作品标题", "短视频名", "笔记标题", "视频标题", "标题和标签", "作品名", "标题", "title"],
  body: ["发布文案1", "发布文案", "文案正文", "对标文案", "正文", "文案", "body", "scripttext", "script"],
  content_type: ["内容类型", "视频体裁", "内容形式", "类型", "contenttype"],
  published_at: ["发布时间", "发布日期", "发表时间", "日期", "publishedat"],
  post_url: ["作品链接", "笔记链接", "视频链接", "对标主链接", "主链接", "内容链接", "作品地址", "链接", "posturl", "url"],
  platform_post_id: ["平台作品id", "作品id", "视频id", "记录id", "postid", "platformpostid"],
  view_count: ["播放量", "观看量", "阅读量", "播放", "观看", "阅读", "views", "viewcount"],
  impression_count: ["曝光量", "曝光", "impressioncount", "impression"],
  like_count: ["爱心赞", "点赞量", "点赞数", "拇指赞", "点赞", "likes", "likecount"],
  comment_count: ["评论量", "评论数", "评论", "comments", "commentcount"],
  share_count: ["转发量", "分享量", "转发", "分享", "shares", "sharecount"],
  favorite_count: ["收藏量", "收藏数", "收藏", "favorites", "favoritecount"],
  follower_gain: ["涨粉数", "粉丝增量", "关注量", "涨粉", "增粉", "followergain"],
  watch_time: ["平均观看时长秒", "平均观看时长", "观看时长", "平均播放时长", "播放时长", "时长", "watchtime"],
  completion_rate: ["5s完播率", "完播率", "完播", "completionrate", "completion"],
  metric_as_of: ["数据统计日期", "数据同步时间", "统计日期", "采集时间", "数据日期", "同步时间", "实际发布时间", "统计时间", "更新时间", "采集日期", "metricasof", "metricdate"],
  metric_source: ["数据来源", "指标来源", "metricsource"],
};

export function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[_（）()%：:.-]/g, "");
}

function aliasList(field: SystemField): string[] {
  const ordered = [...(ALIASES[field.key] ?? []), field.label, field.key];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const alias of ordered) {
    const key = normalizeHeader(alias);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(key);
  }
  return result;
}

function matchHeader(headers: string[], used: Set<string>, alias: string, contains: boolean): string | undefined {
  return headers.find((header) => {
    if (used.has(header)) return false;
    const name = normalizeHeader(header);
    if (name === alias) return true;
    return contains && alias.length >= 3 && name.includes(alias);
  });
}

export function suggestMapping(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const used = new Set<string>();
  const pending = SYSTEM_FIELDS.map((field) => ({ field, aliases: aliasList(field) }));
  for (const item of pending) {
    let header: string | undefined;
    for (const alias of item.aliases) {
      header = matchHeader(headers, used, alias, false);
      if (header) break;
    }
    if (header) {
      mapping[item.field.key] = header;
      used.add(header);
    }
  }
  for (const item of pending) {
    if (mapping[item.field.key]) continue;
    let header: string | undefined;
    for (const alias of item.aliases) {
      header = matchHeader(headers, used, alias, true);
      if (header) break;
    }
    if (header) {
      mapping[item.field.key] = header;
      used.add(header);
    }
  }
  return mapping;
}

export function missingRequired(mapping: FieldMapping): SystemField[] {
  return SYSTEM_FIELDS.filter((field) => field.required && !mapping[field.key]);
}

export type FieldMapping = Record<string, string>;
