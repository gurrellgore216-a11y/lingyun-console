/**
 * Stage 2–4 extension points. These types match PRD §6.1.
 * External tools must not write database tables directly.
 * Stage 2 content intake is implemented at POST /api/extensions/content-intake
 * (see lib/stage2/). Feishu and platform sync routes still return 501.
 * Stage 0 read-only inventory is recorded in ROADMAP.md. Do not copy those
 * tokens into feishu_record_links until a reviewed Stage 3 sync exists.
 */

export type ContentIntakePayload = {
  external_task_id: string;
  source_system: "workbuddy" | "codex" | "feishu" | "manual";
  account_id?: string;
  content_id?: string;
  topic_id?: string;
  title?: string;
  script_text?: string;
  asset_refs?: string[];
  version_label?: string;
  created_at?: string;
  metadata?: Record<string, unknown>;
};

export type FeishuSyncRequest = {
  entity_type: string;
  entity_id: string;
  /** Filled only after a read-only scan of the real Base. Never hardcoded. */
  app_token?: string;
  table_id?: string;
};

export type PlatformSyncRequest = {
  platform: "douyin" | "wechat_channels" | "xiaohongshu";
  account_id: string;
};

export function stageNotEnabled(stage: 2 | 3 | 4, feature: string): never {
  throw new Error(`${feature}属于阶段 ${stage}，当前版本未启用`);
}
