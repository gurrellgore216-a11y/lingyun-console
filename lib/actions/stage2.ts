"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { canTransition, evaluateReview, REVIEW_DECISIONS, type ReviewDecision } from "@/lib/stage2/status";
import { intakeContent } from "@/lib/stage2/intake";
import {
  AssetError,
  linkAssetToContent,
  registerExternalAsset,
  saveAssetFile,
} from "@/lib/stage2/assets";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function back(path: string, message: string, ok = false): never {
  redirect(`${path}?${ok ? "ok" : "error"}=${encodeURIComponent(message)}`);
}

function refreshContent(contentId: string) {
  for (const path of ["/", "/inbox", "/topics", "/assets", "/reviews", "/content", `/content/${contentId}`]) {
    revalidatePath(path);
  }
}

/** 待分配内容指派账号。只允许人在界面上指派，外部工具不能猜账号。 */
export async function assignInboxAction(formData: FormData) {
  const user = await requireUser();
  const contentId = text(formData, "contentId");
  const accountId = text(formData, "accountId");
  if (!contentId || !accountId) back("/inbox", "请选择内容和要指派的账号");
  let message = "";
  try {
    const [content, account] = await Promise.all([
      prisma.contentItem.findFirst({ where: { id: contentId, deletedAt: null } }),
      prisma.platformAccount.findFirst({
        where: { id: accountId, deletedAt: null },
        include: { group: true },
      }),
    ]);
    if (!content) throw new Error("内容不存在");
    if (!account) throw new Error("账号不存在");
    if (content.status === "archived") throw new Error("已归档内容不能再指派");
    const existing = await prisma.contentTarget.findFirst({ where: { contentId, accountId } });
    if (existing) throw new Error("这个内容已经指派给该账号");
    await prisma.$transaction([
      prisma.contentTarget.create({
        data: {
          contentId,
          accountId,
          status: "planned",
          createdBy: user.id,
          sourceType: "manual",
        },
      }),
      ...(content.status === "inbox" && canTransition(content.status, "draft")
        ? [prisma.contentItem.update({ where: { id: contentId }, data: { status: "draft" } })]
        : []),
    ]);
    await writeAudit({
      actorId: user.id,
      action: "assign_inbox_content",
      entityType: "content_item",
      entityId: contentId,
      changedFields: { accountId, from: content.status },
    });
    message = `已指派到 ${account.group.name} · ${account.displayName}`;
  } catch (error) {
    back("/inbox", error instanceof Error ? error.message : "指派失败");
  }
  refreshContent(contentId);
  back("/inbox", message, true);
}

/** 草稿提交人工终审。没有账号的内容不能送审。 */
export async function submitForReviewAction(formData: FormData) {
  const user = await requireUser();
  const contentId = text(formData, "contentId");
  if (!contentId) back("/content", "缺少内容 ID");
  try {
    const [content, targetCount] = await Promise.all([
      prisma.contentItem.findFirst({ where: { id: contentId, deletedAt: null } }),
      prisma.contentTarget.count({ where: { contentId } }),
    ]);
    if (!content) throw new Error("内容不存在");
    if (!canTransition(content.status, "pending_review")) {
      throw new Error(`当前状态「${content.status}」不能提交审核`);
    }
    if (targetCount === 0) throw new Error("还没有指派账号，先去收件箱指派");
    await prisma.contentItem.update({
      where: { id: contentId },
      data: { status: "pending_review" },
    });
    await writeAudit({
      actorId: user.id,
      action: "submit_for_review",
      entityType: "content_item",
      entityId: contentId,
      changedFields: { from: content.status, to: "pending_review" },
    });
  } catch (error) {
    back(`/content/${contentId}`, error instanceof Error ? error.message : "提交失败");
  }
  refreshContent(contentId);
  back("/reviews", "已送审，等待人工终审", true);
}

/** 人工终审：分数由人填，系统只按账号门槛拦截。每次审核都留一条历史。 */
export async function submitReviewAction(formData: FormData) {
  const user = await requireUser();
  const contentId = text(formData, "contentId");
  const versionId = text(formData, "versionId") || null;
  const decision = text(formData, "decision");
  const score = Number(text(formData, "score"));
  const comment = text(formData, "comment") || null;
  if (!contentId) back("/reviews", "缺少内容 ID");
  if (!(REVIEW_DECISIONS as readonly string[]).includes(decision)) {
    back("/reviews", "请选择终审结论");
  }
  if (!Number.isFinite(score) || score < 0 || score > 100) {
    back("/reviews", "评分必须是 0–100 的数字");
  }
  let message = "";
  let passed = false;
  try {
    const content = await prisma.contentItem.findFirst({
      where: { id: contentId, deletedAt: null },
      include: { versions: { orderBy: { versionNo: "desc" }, take: 1 } },
    });
    if (!content) throw new Error("内容不存在");
    if (content.status !== "pending_review") {
      throw new Error(`只有待审核内容能终审，当前是「${content.status}」`);
    }
    const targets = await prisma.contentTarget.findMany({
      where: { contentId },
      include: { account: { include: { profile: true } } },
    });
    const thresholds = targets.map((target) => target.account.profile?.scoreThreshold ?? 85);
    const threshold = thresholds.length > 0 ? Math.max(...thresholds) : 85;
    const evaluation = evaluateReview({
      decision: decision as ReviewDecision,
      score,
      threshold,
      hasTarget: targets.length > 0,
    });
    passed = evaluation.passed;
    if (!canTransition(content.status, evaluation.contentStatus) && evaluation.contentStatus !== content.status) {
      throw new Error(`状态不能从 ${content.status} 变成 ${evaluation.contentStatus}`);
    }
    const reviewedVersionId = versionId || content.versions[0]?.id || null;
    await prisma.$transaction([
      prisma.review.create({
        data: {
          contentId,
          versionId: reviewedVersionId,
          reviewType: "final",
          score,
          result: evaluation.result,
          reviewerId: user.id,
          reviewedAt: new Date(),
          comment: [comment, evaluation.reason].filter(Boolean).join("｜") || null,
          createdBy: user.id,
          sourceType: "manual",
        },
      }),
      prisma.contentItem.update({
        where: { id: contentId },
        data: { status: evaluation.contentStatus },
      }),
      ...(targets.length > 0
        ? [
            prisma.contentTarget.updateMany({
              where: { contentId },
              data: { status: evaluation.targetStatus },
            }),
          ]
        : []),
    ]);
    await writeAudit({
      actorId: user.id,
      action: "final_review",
      entityType: "content_item",
      entityId: contentId,
      changedFields: {
        score,
        threshold,
        decision,
        result: evaluation.result,
        status: evaluation.contentStatus,
      },
    });
    message = `${evaluation.reason}（门槛 ${threshold}）`;
  } catch (error) {
    back("/reviews", error instanceof Error ? error.message : "终审失败");
  }
  refreshContent(contentId);
  back("/reviews", message, passed);
}

/** 选题库：新建选题。 */
export async function createTopicAction(formData: FormData) {
  const user = await requireUser();
  const title = text(formData, "title");
  if (!title) back("/topics", "请填写选题标题");
  const priority = Number(text(formData, "priority") || "0");
  try {
    const groupId = text(formData, "groupId") || null;
    if (groupId) {
      const group = await prisma.accountGroup.findFirst({ where: { id: groupId, deletedAt: null } });
      if (!group) throw new Error("账号组不存在");
    }
    const topic = await prisma.topicIdea.create({
      data: {
        title: title.slice(0, 300),
        painPoint: text(formData, "painPoint") || null,
        accountGroupId: groupId,
        sourceRef: text(formData, "sourceRef") || null,
        priority: Number.isFinite(priority) ? priority : 0,
        status: "open",
        createdBy: user.id,
        sourceType: "manual",
      },
    });
    await writeAudit({
      actorId: user.id,
      action: "create_topic",
      entityType: "topic_idea",
      entityId: topic.id,
      changedFields: { title: topic.title },
    });
  } catch (error) {
    back("/topics", error instanceof Error ? error.message : "新建选题失败");
  }
  revalidatePath("/topics");
  back("/topics", "选题已加入选题库", true);
}

/** 选题转草稿。此时还不指派账号，等收件箱或人工指派。 */
export async function topicToDraftAction(formData: FormData) {
  const user = await requireUser();
  const topicId = text(formData, "topicId");
  try {
    const topic = await prisma.topicIdea.findUnique({ where: { id: topicId } });
    if (!topic) throw new Error("选题不存在");
    const content = await prisma.contentItem.create({
      data: {
        title: topic.title,
        topicId: topic.id,
        status: "draft",
        sourceType: "manual",
        createdBy: user.id,
      },
    });
    await prisma.topicIdea.update({ where: { id: topic.id }, data: { status: "in_progress" } });
    await writeAudit({
      actorId: user.id,
      action: "topic_to_draft",
      entityType: "content_item",
      entityId: content.id,
      changedFields: { topicId: topic.id, title: content.title },
    });
    revalidatePath("/topics");
    revalidatePath("/content");
    redirect(`/content/${content.id}`);
  } catch (error) {
    // redirect 是控制流异常，不能吞掉。
    if (error && typeof error === "object" && "digest" in error && String((error as { digest?: unknown }).digest).includes("NEXT_REDIRECT")) {
      throw error;
    }
    back("/topics", error instanceof Error ? error.message : "转草稿失败");
  }
}

/** 文案库：给内容追加一个新版本，不覆盖旧版本。 */
export async function addVersionAction(formData: FormData) {
  const user = await requireUser();
  const contentId = text(formData, "contentId");
  const body = String(formData.get("body") ?? "");
  if (!contentId) back("/content", "缺少内容 ID");
  if (!body.trim()) back(`/content/${contentId}`, "请填写文案正文");
  try {
    const last = await prisma.contentVersion.findFirst({
      where: { contentId },
      orderBy: { versionNo: "desc" },
    });
    const version = await prisma.contentVersion.create({
      data: {
        contentId,
        versionNo: (last?.versionNo ?? 0) + 1,
        body,
        metadata: { versionLabel: text(formData, "versionLabel") || null },
        status: "draft",
        createdBy: user.id,
        sourceType: "manual",
      },
    });
    await writeAudit({
      actorId: user.id,
      action: "add_content_version",
      entityType: "content_version",
      entityId: version.id,
      changedFields: { contentId, versionNo: version.versionNo },
    });
  } catch (error) {
    back(`/content/${contentId}`, error instanceof Error ? error.message : "新增版本失败");
  }
  revalidatePath(`/content/${contentId}`);
  revalidatePath("/content");
  back(`/content/${contentId}`, "新版本已保存，旧版本保留", true);
}

/** 素材中心：上传本机文件，或登记外部引用。 */
export async function uploadAssetAction(formData: FormData) {
  const user = await requireUser();
  const file = formData.get("file");
  const role = text(formData, "role") || "other";
  const contentId = text(formData, "contentId") || null;
  const versionId = text(formData, "versionId") || null;
  if (!(file instanceof File) || file.size === 0) back("/assets", "请选择素材文件");
  try {
    const { asset, duplicated } = await saveAssetFile({
      buffer: Buffer.from(await file.arrayBuffer()),
      filename: file.name || "asset.bin",
      mimeType: file.type,
      userId: user.id,
    });
    if (contentId) {
      await linkAssetToContent({ assetId: asset.id, contentId, versionId, role, userId: user.id });
    }
    await writeAudit({
      actorId: user.id,
      action: "upload_asset",
      entityType: "asset",
      entityId: asset.id,
      changedFields: { fileName: asset.fileName, size: file.size, contentId, role },
    });
    revalidatePath("/assets");
    if (contentId) revalidatePath(`/content/${contentId}`);
    back("/assets", duplicated ? "文件内容与已有素材相同，已复用原记录" : "素材已上传", true);
  } catch (error) {
    const message = error instanceof AssetError ? error.message : "上传失败";
    back("/assets", message);
  }
}

export async function registerAssetRefAction(formData: FormData) {
  const user = await requireUser();
  try {
    const { asset, duplicated } = await registerExternalAsset(text(formData, "ref"), user.id);
    await writeAudit({
      actorId: user.id,
      action: "register_asset_ref",
      entityType: "asset",
      entityId: asset.id,
      changedFields: { ref: asset.storageKey },
    });
    revalidatePath("/assets");
    back("/assets", duplicated ? "这个引用已经登记过" : "外部引用已登记（未下载文件）", true);
  } catch (error) {
    back("/assets", error instanceof AssetError ? error.message : "登记失败");
  }
}

/** 已有素材挂到内容 / 某一版。 */
export async function linkAssetAction(formData: FormData) {
  const user = await requireUser();
  const assetId = text(formData, "assetId");
  const contentId = text(formData, "contentId");
  const versionId = text(formData, "versionId") || null;
  const role = text(formData, "role") || "other";
  try {
    const result = await linkAssetToContent({
      assetId,
      contentId,
      versionId,
      role,
      userId: user.id,
    });
    await writeAudit({
      actorId: user.id,
      action: "link_asset",
      entityType: "content_asset_link",
      entityId: result.link.id,
      changedFields: { assetId, contentId, versionId, role },
    });
  } catch (error) {
    back("/assets", error instanceof AssetError ? error.message : "绑定失败");
  }
  revalidatePath("/assets");
  revalidatePath(`/content/${contentId}`);
  back("/assets", "素材已挂到内容", true);
}

/**
 * 人工粘贴 Word / 文档正文成草稿：选账号直接进草稿，不选进待分配收件箱。
 * 与外部 /api/extensions/content-intake 共用同一写入口，保证不会绕开发稿状态机。
 */
export async function submitManualDraftAction(formData: FormData) {
  const user = await requireUser();
  const title = text(formData, "title");
  const scriptText = String(formData.get("scriptText") ?? "");
  const accountId = text(formData, "accountId") || undefined;
  if (!title) back("/inbox", "请填写标题");
  if (!scriptText.trim()) back("/inbox", "请粘贴正文（口播稿 / 文案 / 笔记正文）");
  const externalTaskId = `manual:${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  try {
    const result = await intakeContent(
      {
        external_task_id: externalTaskId,
        source_system: "manual",
        title,
        script_text: scriptText,
        ...(accountId ? { account_id: accountId } : {}),
        asset_refs: [],
        metadata: { via: "manual_form" },
      },
      user.id,
    );
    revalidatePath("/");
    revalidatePath("/inbox");
    revalidatePath("/content");
    back(
      "/inbox",
      result.accountId
        ? "已按草稿保存到所选账号，可进入内容档案送审"
        : "已进入待分配收件箱，先指派账号再进入审核流程",
      true,
    );
  } catch (error) {
    back("/inbox", error instanceof Error ? error.message : "正文保存失败");
  }
}
