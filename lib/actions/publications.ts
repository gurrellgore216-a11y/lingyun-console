"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAudit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isYmd, parseDateTimeInput, shanghaiEndOfDay, shanghaiYmd } from "@/lib/dates";
import {
  emptyAvailability,
  emptyMetricMap,
  hasProvidedMetric,
  METRIC_FIELDS,
  parseMetricCell,
} from "@/lib/metrics";
import { appendMetricSnapshot } from "@/lib/metrics-store";
import { buildDedupeKey, normalizePostUrl } from "@/lib/urls";
import type { ActionState } from "@/lib/actions/accounts";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export async function registerPublicationAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const accountId = text(formData, "accountId");
  const title = text(formData, "title");
  const body = String(formData.get("body") ?? "").trim();
  const publishedRaw = text(formData, "publishedAt");
  const publishedAt = parseDateTimeInput(publishedRaw.replace("T", " "));
  if (!accountId) return { ok: false, message: "请选择账号" };
  if (!title) return { ok: false, message: "请填写标题" };
  if (!publishedAt) return { ok: false, message: "发布时间无法解析，按北京时间填写" };
  const account = await prisma.platformAccount.findFirst({
    where: { id: accountId, deletedAt: null },
  });
  if (!account) return { ok: false, message: "账号不存在" };
  const postUrl = text(formData, "postUrl") || null;
  const platformPostId = text(formData, "platformPostId") || null;
  const normalizedUrl = postUrl ? normalizePostUrl(postUrl) : null;
  const dedupeKey = buildDedupeKey({
    accountId,
    platformPostId,
    normalizedUrl,
    title,
    publishedDay: shanghaiYmd(publishedAt),
  });
  const existing = await prisma.publication.findUnique({ where: { dedupeKey } });
  if (existing) return { ok: false, message: "这条发布已经登记过，没有新建重复作品" };
  const content = await prisma.contentItem.create({
    data: {
      title,
      contentType: text(formData, "contentType") || "视频",
      sourceType: "manual",
      status: "published",
      createdBy: user.id,
      versions: {
        create: {
          versionNo: 1,
          body,
          status: "final",
          sourceType: "manual",
          createdBy: user.id,
        },
      },
    },
    include: { versions: true },
  });
  const publication = await prisma.publication.create({
    data: {
      contentId: content.id,
      versionId: content.versions[0].id,
      accountId,
      title,
      platformPostId,
      postUrl,
      normalizedUrl,
      dedupeKey,
      publishedAt,
      status: "published",
      sourceType: "manual",
      createdBy: user.id,
    },
  });
  await writeAudit({
    actorId: user.id,
    action: "register_publication",
    entityType: "publication",
    entityId: publication.id,
    changedFields: { accountId, title, publishedAt: publishedAt.toISOString() },
  });
  revalidatePath("/publications");
  revalidatePath("/");
  redirect(`/publications/${publication.id}`);
}

export async function addMetricAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const publicationId = text(formData, "publicationId");
  const metricDate = text(formData, "metricDate");
  if (!isYmd(metricDate)) return { ok: false, message: "请填写统计日期" };
  const publication = await prisma.publication.findFirst({
    where: { id: publicationId, deletedAt: null },
  });
  if (!publication) return { ok: false, message: "作品不存在" };
  const metrics = emptyMetricMap();
  const availability = emptyAvailability();
  const rawValues: Record<string, string> = {};
  for (const field of METRIC_FIELDS) {
    const raw = String(formData.get(field) ?? "");
    rawValues[field] = raw.trim();
    const parsed = parseMetricCell(raw, field);
    if (!parsed.ok) return { ok: false, message: parsed.message };
    metrics[field] = parsed.value;
    availability[field] = parsed.availability;
  }
  if (!hasProvidedMetric(availability)) {
    return {
      ok: false,
      message: "没有可写入的指标。留空表示未提供，请至少填一项；要记录 0 请填 0。",
    };
  }
  const metricSource = text(formData, "metricSource") || "人工补录";
  const result = await appendMetricSnapshot(prisma, {
    publicationId,
    metricAsOf: shanghaiEndOfDay(metricDate),
    metricSource,
    metrics,
    rawValues,
    availability,
    userId: user.id,
    sourceType: "manual",
  });
  await writeAudit({
    actorId: user.id,
    action: result === "inserted" ? "append_metric" : "append_metric_duplicate",
    entityType: "publication",
    entityId: publicationId,
    changedFields: { metricDate, metricSource, result },
  });
  revalidatePath(`/publications/${publicationId}`);
  if (result === "duplicate") {
    return {
      ok: false,
      message: "同样来源、同一统计日、相同数值的快照已经存在，没有覆盖旧记录。",
    };
  }
  return { ok: true, message: "已追加一条快照，之前的记录仍在。" };
}

/** 保存作品复盘笔记：空文本清空（存 null，不留空串）。笔记挂在这次发布记录上，和指标快照同屏对照。 */
export async function saveReviewNoteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const publicationId = text(formData, "publicationId");
  const note = String(formData.get("reviewNote") ?? "").trim();
  if (!publicationId) return { ok: false, message: "作品不存在" };
  const publication = await prisma.publication.findFirst({ where: { id: publicationId, deletedAt: null } });
  if (!publication) return { ok: false, message: "作品不存在或已删除" };
  await prisma.publication.update({
    where: { id: publicationId },
    data: { reviewNote: note || null },
  });
  await writeAudit({
    actorId: user.id,
    action: "save_review_note",
    entityType: "publication",
    entityId: publicationId,
    changedFields: { hasNote: Boolean(note), length: note.length },
  });
  revalidatePath(`/publications/${publicationId}`);
  return { ok: true, message: note ? "复盘笔记已保存，下次复盘可在此继续补充。" : "复盘笔记已清空。" };
}
