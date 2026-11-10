"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAudit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { missingRequired, type FieldMapping } from "@/lib/import/fields";
import { ImportFileError } from "@/lib/import/parse";
import { commitBatch } from "@/lib/import/commit";
import { quickImport, validateStoredBatch } from "@/lib/import/service";
import { prisma } from "@/lib/db";

function failImport(message: string): never {
  redirect(`/import?error=${encodeURIComponent(message)}`);
}

export async function quickImportAction(formData: FormData) {
  const user = await requireUser();
  const accountId = String(formData.get("accountId") ?? "").trim();
  const file = formData.get("file");
  if (!accountId) failImport("请先选择要导入的账号");
  if (!(file instanceof File) || file.size === 0) failImport("请选择 CSV 或 Excel 文件");
  try {
    const result = await quickImport({
      buffer: Buffer.from(await file.arrayBuffer()),
      filename: file.name || "upload.csv",
      userId: user.id,
      accountId,
      fallbackMetricDateToPublished: true,
    });
    revalidatePath("/");
    revalidatePath("/publications");
    revalidatePath("/imports");
    if (result.missing.length > 0) {
      redirect(`/import?batch=${result.batchId}&gap=1`);
    }
    redirect(`/imports/${result.batchId}`);
  } catch (error) {
    if (error instanceof ImportFileError) failImport(error.message);
    throw error;
  }
}

export async function completeImportAction(formData: FormData) {
  const user = await requireUser();
  const batchId = String(formData.get("batchId") ?? "");
  const batch = await prisma.importBatch.findUnique({ where: { id: batchId } });
  if (!batch) failImport("导入批次不存在");
  const stored =
    batch.mapping && typeof batch.mapping === "object" && !Array.isArray(batch.mapping)
      ? (batch.mapping as { fields?: FieldMapping; metricSourceDefault?: string | null; fallbackMetricDateToPublished?: boolean | null })
      : {};
  const mapping: FieldMapping = { ...(stored.fields ?? {}) };
  for (const [key, value] of formData.entries()) {
    if (typeof key === "string" && key.startsWith("map.") && typeof value === "string" && value.trim()) {
      mapping[key.slice(4)] = value.trim();
    }
  }
  const missing = missingRequired(mapping);
  if (missing.length > 0) {
    redirect(`/import?batch=${batchId}&gap=1&error=${encodeURIComponent(`还要指定：${missing.map((field) => field.label).join("、")}`)}`);
  }
  if (!batch.accountId) failImport("请先选择要导入的账号");
  try {
    await validateStoredBatch({
      batchId,
      mapping,
      defaultAccountId: batch.accountId,
      userId: user.id,
      forceAccount: true,
      metricSourceDefault: stored.metricSourceDefault || undefined,
      fallbackMetricDateToPublished: stored.fallbackMetricDateToPublished !== false,
    });
    const summary = await commitBatch(batchId, user.id);
    await writeAudit({
      actorId: user.id,
      action: "commit_import",
      entityType: "import_batch",
      entityId: batchId,
      changedFields: summary,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "导入失败";
    redirect(`/import?batch=${batchId}&gap=1&error=${encodeURIComponent(message)}`);
  }
  revalidatePath("/");
  revalidatePath("/publications");
  revalidatePath("/imports");
  redirect(`/imports/${batchId}`);
}
