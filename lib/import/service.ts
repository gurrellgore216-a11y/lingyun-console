import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { listAccountRefs } from "@/lib/accounts";
import { missingRequired, SYSTEM_FIELDS, suggestMapping, type FieldMapping } from "@/lib/import/fields";
import { ImportFileError, parseTabularFile } from "@/lib/import/parse";
import { readImportFile, saveImportFile } from "@/lib/import/storage";
import { validateRows } from "@/lib/import/validate";
import { commitBatch, loadDedupeKeys, type CommitSummary } from "@/lib/import/commit";

const MAX_BYTES = 8 * 1024 * 1024;

export async function createBatchFromUpload(input: {
  buffer: Buffer;
  filename: string;
  userId: string;
  accountId?: string | null;
}) {
  if (input.buffer.length === 0) throw new ImportFileError("文件是空的");
  if (input.buffer.length > MAX_BYTES) throw new ImportFileError("文件超过 8MB");
  const table = await parseTabularFile(input.buffer, input.filename);
  const id = randomUUID();
  const saved = await saveImportFile(id, input.filename, input.buffer);
  const batch = await prisma.importBatch.create({
    data: {
      id,
      sourceFile: input.filename.slice(0, 200),
      storageKey: saved.storageKey,
      fileSha256: saved.sha256,
      fileSizeBytes: input.buffer.length,
      headers: table.headers,
      totalRows: table.rows.length,
      status: "uploaded",
      createdBy: input.userId,
      sourceType: "import",
      accountId: input.accountId ?? null,
      mapping: {
        fields: suggestMapping(table.headers),
        defaultAccountId: input.accountId ?? null,
        forceAccount: Boolean(input.accountId),
      },
    },
  });
  return batch;
}

export async function validateStoredBatch(input: {
  batchId: string;
  mapping: FieldMapping;
  defaultAccountId: string | null;
  userId: string;
  forceAccount?: boolean;
  metricSourceDefault?: string;
  fallbackMetricDateToPublished?: boolean;
}) {
  const batch = await prisma.importBatch.findUnique({ where: { id: input.batchId } });
  if (!batch) throw new Error("导入批次不存在");
  if (batch.status === "committed" || batch.status === "partial") {
    throw new Error("这个批次已经写入，不能重新映射");
  }
  if (!input.mapping.title || !input.mapping.published_at) {
    throw new Error("请映射标题和发布时间");
  }
  if (!input.forceAccount && !input.mapping.account_name && !input.mapping.platform_uid && !input.defaultAccountId) {
    throw new Error("请先选择要导入的账号");
  }
  if (input.forceAccount && !input.defaultAccountId) {
    throw new Error("请先选择要导入的账号");
  }
  for (const field of SYSTEM_FIELDS) {
    const header = input.mapping[field.key];
    if (header && !(batch.headers as string[]).includes(header)) {
      throw new Error(`字段「${field.label}」映射到了不存在的列`);
    }
  }
  const table = await parseTabularFile(await readImportFile(batch.storageKey), batch.sourceFile);
  const accounts = await listAccountRefs();
  const existing = await loadDedupeKeys();
  const validated = validateRows({
    rows: table.rows,
    mapping: input.mapping,
    defaultAccountId: input.defaultAccountId,
    accounts,
    existingDedupeKeys: existing,
    forceAccount: input.forceAccount,
    metricSourceDefault: input.metricSourceDefault,
    fallbackMetricDateToPublished: input.fallbackMetricDateToPublished,
  });
  await prisma.$transaction(async (tx) => {
    await tx.importRow.deleteMany({ where: { batchId: batch.id } });
    await tx.importRow.createMany({
      data: validated.map((row) => ({
        batchId: batch.id,
        rowNo: row.rowNo,
        rawData: row.raw as Prisma.InputJsonValue,
        normalizedData: row.normalized
          ? (row.normalized as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
        errorCode: row.errors[0]?.code ?? null,
        errorDetail:
          [...row.errors.map((issue) => issue.message), ...row.notices].join("；") || null,
        status: row.status,
      })),
    });
    const invalid = validated.filter((row) => row.status === "invalid").length;
    const ready = validated.filter((row) => row.status === "ready").length;
    const duplicate = validated.filter((row) => row.status === "duplicate").length;
    await tx.importBatch.update({
      where: { id: batch.id },
      data: {
        status: "validated",
        mapping: {
          fields: input.mapping,
          defaultAccountId: input.defaultAccountId,
          forceAccount: Boolean(input.forceAccount),
          metricSourceDefault: input.metricSourceDefault ?? null,
          fallbackMetricDateToPublished: input.fallbackMetricDateToPublished ?? null,
        },
        accountId: input.defaultAccountId,
        totalRows: validated.length,
        validRows: ready,
        failedRows: invalid,
        duplicateRows: duplicate,
        createdBy: input.userId,
      },
    });
  });
}

export async function runImport(input: {
  buffer: Buffer;
  filename: string;
  userId: string;
  mapping?: FieldMapping;
  defaultAccountId?: string | null;
}): Promise<{ batchId: string; summary: CommitSummary }> {
  const batch = await createBatchFromUpload(input);
  const table = await parseTabularFile(input.buffer, input.filename);
  const mapping = input.mapping ?? suggestMapping(table.headers);
  await validateStoredBatch({
    batchId: batch.id,
    mapping,
    defaultAccountId: input.defaultAccountId ?? null,
    userId: input.userId,
  });
  const summary = await commitBatch(batch.id, input.userId);
  return { batchId: batch.id, summary };
}

export type QuickImportResult = {
  batchId: string;
  missing: { key: string; label: string }[];
  summary?: CommitSummary;
};

export async function quickImport(input: {
  buffer: Buffer;
  filename: string;
  userId: string;
  accountId: string;
  mappingOverrides?: FieldMapping;
  metricSourceDefault?: string;
  fallbackMetricDateToPublished?: boolean;
}): Promise<QuickImportResult> {
  const batch = await createBatchFromUpload({
    buffer: input.buffer,
    filename: input.filename,
    userId: input.userId,
    accountId: input.accountId,
  });
  const stored =
    batch.mapping && typeof batch.mapping === "object" && !Array.isArray(batch.mapping)
      ? (batch.mapping as { fields?: FieldMapping })
      : {};
  const mapping = { ...(stored.fields ?? {}), ...(input.mappingOverrides ?? {}) };
  const missing = missingRequired(mapping).map((field) => ({ key: field.key, label: field.label }));
  if (missing.length > 0) {
    await prisma.importBatch.update({
      where: { id: batch.id },
      data: {
        mapping: {
          fields: mapping,
          defaultAccountId: input.accountId,
          forceAccount: true,
          metricSourceDefault: input.metricSourceDefault ?? null,
        },
        accountId: input.accountId,
      },
    });
    return { batchId: batch.id, missing };
  }
  await validateStoredBatch({
    batchId: batch.id,
    mapping,
    defaultAccountId: input.accountId,
    userId: input.userId,
    forceAccount: true,
    metricSourceDefault: input.metricSourceDefault,
    fallbackMetricDateToPublished: input.fallbackMetricDateToPublished ?? true,
  });
  const summary = await commitBatch(batch.id, input.userId);
  return { batchId: batch.id, missing: [], summary };
}
