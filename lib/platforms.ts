export const PLATFORMS = ["douyin", "wechat_channels", "xiaohongshu"] as const;

export type PlatformCode = (typeof PLATFORMS)[number];

export const PLATFORM_LABEL: Record<PlatformCode, string> = {
  douyin: "抖音",
  wechat_channels: "视频号",
  xiaohongshu: "小红书",
};

const ALIASES: Record<string, PlatformCode> = {
  抖音: "douyin",
  douyin: "douyin",
  dy: "douyin",
  视频号: "wechat_channels",
  微信视频号: "wechat_channels",
  channels: "wechat_channels",
  wechat_channels: "wechat_channels",
  wechatchannels: "wechat_channels",
  小红书: "xiaohongshu",
  红书: "xiaohongshu",
  xhs: "xiaohongshu",
  xiaohongshu: "xiaohongshu",
};

export function parsePlatform(input: string): PlatformCode | null {
  const key = input.trim().toLowerCase().replace(/\s+/g, "");
  return ALIASES[key] ?? ALIASES[input.trim()] ?? null;
}

export function isPlatformCode(value: string): value is PlatformCode {
  return (PLATFORMS as readonly string[]).includes(value);
}

export const SOURCE_LABEL: Record<string, string> = {
  manual: "人工",
  import: "导入",
  workbuddy: "WorkBuddy",
  codex: "Codex",
  feishu: "飞书",
  system: "系统",
};

export function sourceLabel(source: string): string {
  return SOURCE_LABEL[source] ?? source;
}

export const ACCOUNT_STATUS_LABEL: Record<string, string> = {
  active: "在营",
  paused: "暂停",
  archived: "归档",
};

export const PUBLICATION_STATUS_LABEL: Record<string, string> = {
  published: "已发布",
  failed: "发布失败",
  withdrawn: "已撤回",
};

export const CONTENT_STATUS_LABEL: Record<string, string> = {
  inbox: "待分配",
  draft: "草稿",
  pending_review: "待审核",
  ready: "发布就绪",
  rejected: "已否决",
  approved: "审核通过",
  published: "已发布",
  archived: "已归档",
};

export const ASSET_ROLE_LABEL: Record<string, string> = {
  reference: "参考素材",
  cover: "封面",
  script: "文案",
  footage: "成片 / 原片",
  audio: "音频",
  other: "其他",
};
