/** 阶段 2 的状态机与规则。这里全是纯函数，不碰数据库，方便单测。 */

export const CONTENT_STATES = {
  inbox: "inbox",
  draft: "draft",
  pendingReview: "pending_review",
  ready: "ready",
  rejected: "rejected",
  published: "published",
  archived: "archived",
} as const;

export type ContentState = (typeof CONTENT_STATES)[keyof typeof CONTENT_STATES];

/** 允许的状态流转。发布就绪不是发布，系统不自动发布。 */
export const TRANSITIONS: Record<string, readonly string[]> = {
  inbox: ["draft", "archived"],
  draft: ["pending_review", "inbox", "archived"],
  pending_review: ["ready", "draft", "rejected", "archived"],
  ready: ["draft", "published", "archived"],
  rejected: ["draft", "pending_review", "archived"],
  published: ["archived"],
  archived: [],
};

export function canTransition(from: string, to: string): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export const INTAKE_SOURCES = ["workbuddy", "codex", "feishu", "manual"] as const;
export type IntakeSource = (typeof INTAKE_SOURCES)[number];

export const REVIEW_DECISIONS = ["approve", "request_changes", "reject"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export type IntakeInput = {
  external_task_id: string;
  source_system: IntakeSource;
  account_id?: string;
  content_id?: string;
  topic_id?: string;
  title?: string;
  script_text?: string;
  asset_refs: string[];
  version_label?: string;
  created_at?: string;
  metadata: Record<string, unknown>;
};

export type ParseResult =
  | { ok: true; value: IntakeInput }
  | { ok: false; errors: string[] };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** 收件箱统一提交协议。校验失败逐条说明，不静默丢字段。 */
export function parseIntakePayload(input: unknown): ParseResult {
  if (!isPlainObject(input)) return { ok: false, errors: ["请求体必须是 JSON 对象"] };
  const errors: string[] = [];
  const externalTaskId = str(input.external_task_id).slice(0, 200);
  if (!externalTaskId) errors.push("external_task_id 必填");

  const source = str(input.source_system);
  if (!(INTAKE_SOURCES as readonly string[]).includes(source)) {
    errors.push(`source_system 只能是 ${INTAKE_SOURCES.join(" / ")}`);
  }

  const contentId = str(input.content_id) || undefined;
  const title = str(input.title).slice(0, 300) || undefined;
  if (!contentId && !title) errors.push("新建内容必须给 title，追加版本必须给 content_id");

  let assetRefs: string[] = [];
  if (input.asset_refs !== undefined) {
    if (!Array.isArray(input.asset_refs)) {
      errors.push("asset_refs 必须是数组");
    } else {
      if (input.asset_refs.length > 50) errors.push("asset_refs 最多 50 条");
      assetRefs = input.asset_refs
        .map((ref) => (typeof ref === "string" ? ref.trim() : ""))
        .filter(Boolean)
        .slice(0, 50);
    }
  }

  let metadata: Record<string, unknown> = {};
  if (input.metadata !== undefined) {
    if (!isPlainObject(input.metadata)) errors.push("metadata 必须是对象");
    else metadata = input.metadata;
  }

  const createdAt = str(input.created_at);
  if (createdAt && Number.isNaN(Date.parse(createdAt))) errors.push("created_at 不是有效时间");

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      external_task_id: externalTaskId,
      source_system: source as IntakeSource,
      ...(str(input.account_id) ? { account_id: str(input.account_id) } : {}),
      ...(contentId ? { content_id: contentId } : {}),
      ...(str(input.topic_id) ? { topic_id: str(input.topic_id) } : {}),
      ...(title ? { title } : {}),
      ...(typeof input.script_text === "string" ? { script_text: input.script_text } : {}),
      asset_refs: assetRefs,
      ...(str(input.version_label) ? { version_label: str(input.version_label) } : {}),
      ...(createdAt ? { created_at: createdAt } : {}),
      metadata,
    },
  };
}

/** 账号没填就是待分配；外部工具不能按文件名或标题猜账号。 */
export function intakeStatus(accountId?: string): ContentState {
  return accountId ? CONTENT_STATES.draft : CONTENT_STATES.inbox;
}

export type ReviewEvaluation = {
  passed: boolean;
  result: "approved" | "changes_requested" | "rejected";
  contentStatus: ContentState;
  targetStatus: "ready" | "planned";
  reason: string;
};

/**
 * 人工终审 + 评分门槛。不自动打分：分数由人填，系统只按账号门槛拦截。
 * 多个目标账号时传入其中最高的门槛。
 */
export function evaluateReview(input: {
  decision: ReviewDecision;
  score: number;
  threshold: number;
  hasTarget: boolean;
}): ReviewEvaluation {
  const { decision, hasTarget } = input;
  const score = Number(input.score);
  const threshold = Number(input.threshold);
  if (!Number.isFinite(score) || score < 0 || score > 100) {
    return {
      passed: false,
      result: "changes_requested",
      contentStatus: CONTENT_STATES.pendingReview,
      targetStatus: "planned",
      reason: "评分必须是 0–100 的数字",
    };
  }
  const gate = Number.isFinite(threshold) ? Math.min(100, Math.max(0, threshold)) : 85;
  if (decision === "approve" && !hasTarget) {
    return {
      passed: false,
      result: "changes_requested",
      contentStatus: CONTENT_STATES.draft,
      targetStatus: "planned",
      reason: "还没有指派账号，不能发布就绪。先去收件箱指派账号。",
    };
  }
  if (decision === "approve" && score < gate) {
    return {
      passed: false,
      result: "changes_requested",
      contentStatus: CONTENT_STATES.draft,
      targetStatus: "planned",
      reason: `评分 ${score} 低于该账号门槛 ${gate}，已强制退回，不能发布就绪。`,
    };
  }
  if (decision === "approve") {
    return {
      passed: true,
      result: "approved",
      contentStatus: CONTENT_STATES.ready,
      targetStatus: "ready",
      reason: `评分 ${score} 达到门槛 ${gate}，发布就绪。系统不会自动发布。`,
    };
  }
  if (decision === "reject") {
    return {
      passed: false,
      result: "rejected",
      contentStatus: CONTENT_STATES.rejected,
      targetStatus: "planned",
      reason: "人工终审否决，退回内容池。",
    };
  }
  return {
    passed: false,
    result: "changes_requested",
    contentStatus: CONTENT_STATES.draft,
    targetStatus: "planned",
    reason: "要求修改，退回草稿。",
  };
}
