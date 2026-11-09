import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { appendMetricSnapshot } from "@/lib/metrics-store";
import type { NormalizedImportRow } from "@/lib/import/validate";

export type CommitSummary = {
  total: number;
  inserted: number;
  duplicate: number;
  metricsAppended: number;
  invalid: number;
  failed: number;
};

function asNormalized(value: Prisma.JsonValue | null): NormalizedImportRow | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as unknown as NormalizedImportRow;
}

async function ensureContent(
  tx: Prisma.TransactionClient,
  row: NormalizedImportRow,
  userId: string,
  batchId: string,
) {
  if (row.externalKey) {
    const existing = await tx.contentItem.findUnique({
      where: { externalKey: row.externalKey },
    });
    if (existing) {
      const latest = await tx.contentVersion.findFirst({
        where: { contentId: existing.id },
        orderBy: { versionNo: "desc" },
      });
      if (latest && latest.body === row.body) {
        return { contentId: existing.id, versionId: latest.id };
      }
      const version = await tx.contentVersion.create({
        data: {
          contentId: existing.id,
          versionNo: (latest?.versionNo ?? 0) + 1,
          body: row.body,
          status: "imported",
          sourceType: "import",
          createdBy: userId,
          metadata: { importBatchId: batchId },
        },
      });
      return { contentId: existing.id, versionId: version.id };
    }
  }

  const content = await tx.contentItem.create({
    data: {
      title: row.title,
      contentType: row.contentType || "视频",
      externalKey: row.externalKey,
      sourceType: "import",
      status: "published",
      createdBy: userId,
    },
  });
  const version = await tx.contentVersion.create({
    data: {
      contentId: content.id,
      versionNo: 1,
      body: row.body,
      status: "imported",
      sourceType: "import",
      createdBy: userId,
      metadata: { importBatchId: batchId },
    },
  });
  return { contentId: content.id, versionId: version.id };
}

async function writeMetrics(
  tx: Prisma.TransactionClient,
  publicationId: string,
  row: NormalizedImportRow,
  userId: string,
) {
  if (!row.metrics || !row.availability || !row.metricAsOf) return "skipped" as const;
  const result = await appendMetricSnapshot(tx, {
    publicationId,
    metricAsOf: new Date(row.metricAsOf),
    metricSource: row.metricSource || "导入",
    metrics: row.metrics,
    rawValues: row.rawMetrics,
    availability: row.availability,
    userId,
    sourceType: "import",
  });
  return result === "inserted" ? ("appended" as const) : ("skipped" as const);
}

export async function commitBatch(batchId: string, userId: string): Promise<CommitSummary> {
  const batch = await prisma.importBatch.findUnique({ where: { id: batchId } });
  if (!batch) throw new Error("导入批次不存在");
  if (batch.status === "uploaded") throw new Error("请先完成字段映射和校验");

  const rows = await prisma.importRow.findMany({
    where: { batchId },
    orderBy: { rowNo: "asc" },
  });

  if (batch.status === "committed") {
    return summarize(rows);
  }

  for (const row of rows) {
    if (row.status === "invalid" || row.status === "inserted" || row.status === "metrics_appended") {
      continue;
    }
    if (row.status !== "ready" && row.status !== "duplicate" && row.status !== "failed") continue;
    const normalized = asNormalized(row.normalizedData);
    if (!normalized) {
      await prisma.importRow.update({
        where: { id: row.id },
        data: { status: "failed", errorCode: "NORMALIZE", errorDetail: "缺少规范化数据" },
      });
      continue;
    }
    try {
      await prisma.$transaction(async (tx) => {
        const existing = await tx.publication.findUnique({
          where: { dedupeKey: normalized.dedupeKey },
        });
        if (existing) {
          const metricResult = await writeMetrics(tx, existing.id, normalized, userId);
          await tx.importRow.update({
            where: { id: row.id },
            data: {
              status: metricResult === "appended" ? "metrics_appended" : "duplicate",
              recordRef: existing.id,
              errorCode: null,
              errorDetail: null,
            },
          });
          return;
        }
        if (row.status === "duplicate") {
          await tx.importRow.update({
            where: { id: row.id },
            data: {
              status: "failed",
              errorCode: "DUPLICATE_MISSING",
              errorDetail: "标记为重复，但主库里还没有对应作品",
            },
          });
          return;
        }
        const linked = await ensureContent(tx, normalized, userId, batchId);
        const publication = await tx.publication.create({
          data: {
            contentId: linked.contentId,
            versionId: linked.versionId,
            accountId: normalized.accountId,
            title: normalized.title,
            platformPostId: normalized.platformPostId,
            postUrl: normalized.postUrl,
            normalizedUrl: normalized.normalizedUrl,
            dedupeKey: normalized.dedupeKey,
            publishedAt: new Date(normalized.publishedAt),
            status: "published",
            importBatchId: batchId,
            sourceType: "import",
            createdBy: userId,
          },
        });
        await writeMetrics(tx, publication.id, normalized, userId);
        await tx.importRow.update({
          where: { id: row.id },
          data: {
            status: "inserted",
            recordRef: publication.id,
            errorCode: null,
            errorDetail: null,
          },
        });
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "写入失败";
      await prisma.importRow.update({
        where: { id: row.id },
        data: { status: "failed", errorCode: "WRITE_FAILED", errorDetail: message.slice(0, 500) },
      });
    }
  }

  const fresh = await prisma.importRow.findMany({ where: { batchId } });
  const summary = summarize(fresh);
  await prisma.importBatch.update({
    where: { id: batchId },
    data: {
      status: summary.failed > 0 ? "partial" : "committed",
      committedRows: summary.inserted,
      duplicateRows: summary.duplicate + summary.metricsAppended,
      failedRows: summary.invalid + summary.failed,
      validRows: summary.inserted + summary.duplicate + summary.metricsAppended,
      committedAt: new Date(),
    },
  });
  return summary;
}

function summarize(rows: { status: string }[]): CommitSummary {
  const summary: CommitSummary = {
    total: rows.length,
    inserted: 0,
    duplicate: 0,
    metricsAppended: 0,
    invalid: 0,
    failed: 0,
  };
  for (const row of rows) {
    if (row.status === "inserted") summary.inserted += 1;
    else if (row.status === "duplicate") summary.duplicate += 1;
    else if (row.status === "metrics_appended") summary.metricsAppended += 1;
    else if (row.status === "invalid") summary.invalid += 1;
    else if (row.status === "failed") summary.failed += 1;
  }
  return summary;
}

export async function loadDedupeKeys(): Promise<Set<string>> {
  const rows = await prisma.publication.findMany({
    where: { deletedAt: null },
    select: { dedupeKey: true },
  });
  return new Set(rows.map((row) => row.dedupeKey));
}
