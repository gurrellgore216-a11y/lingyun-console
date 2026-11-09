"use server";

import Papa from "papaparse";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { FeishuError } from "@/lib/feishu/client";
import { loadBitable, saveAndTestFeishu } from "@/lib/feishu/settings";
import { quickImport } from "@/lib/import/service";
import { writeAudit } from "@/lib/audit";

function back(message: string, extra = ""): never {
  redirect(`/feishu?error=${encodeURIComponent(message)}${extra}`);
}

function rethrowRedirect(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    String((error as { digest?: unknown }).digest).includes("NEXT_REDIRECT")
  ) {
    throw error;
  }
}

export async function saveFeishuAction(formData: FormData) {
  const user = await requireUser();
  const appId = String(formData.get("appId") ?? "");
  const appSecret = String(formData.get("appSecret") ?? "").trim();
  try {
    await saveAndTestFeishu({
      appId,
      appSecret: appSecret || null,
      userId: user.id,
    });
    await writeAudit({
      actorId: user.id,
      action: "feishu_connect",
      entityType: "integration_setting",
      entityId: "feishu",
      changedFields: { appId: appId.trim(), connected: true },
    });
  } catch (error) {
    back(error instanceof Error ? error.message : "连接失败");
  }
  revalidatePath("/feishu");
  revalidatePath("/");
  redirect("/feishu?ok=1");
}

export async function importFeishuTableAction(formData: FormData) {
  const user = await requireUser();
  const accountId = String(formData.get("accountId") ?? "").trim();
  const appToken = String(formData.get("appToken") ?? "").trim();
  const tableId = String(formData.get("tableId") ?? "").trim();
  const tableName = String(formData.get("tableName") ?? "").trim();
  if (!accountId) back("请选择要导入的账号", `&base=${encodeURIComponent(appToken)}`);
  if (!appToken || !tableId) back("请选择一个多维表格");
  try {
    const sheet = await loadBitable(appToken, tableId);
    if (sheet.headers.length === 0) throw new FeishuError("这张表没有字段");
    if (sheet.rows.length === 0) throw new FeishuError("这张表没有记录");
    const csv = Papa.unparse({
      fields: sheet.headers,
      data: sheet.rows.map((row) => sheet.headers.map((header) => row.cells[header] ?? "")),
    });
    const result = await quickImport({
      buffer: Buffer.from(`\uFEFF${csv}`, "utf8"),
      filename: `飞书-${tableName || tableId}.csv`,
      userId: user.id,
      accountId,
      metricSourceDefault: "飞书",
    });
    await writeAudit({
      actorId: user.id,
      action: "feishu_import",
      entityType: "import_batch",
      entityId: result.batchId,
      changedFields: {
        appToken,
        tableId,
        accountId,
        truncated: sheet.truncated,
        missing: result.missing.map((field) => field.key),
      },
    });
    revalidatePath("/");
    revalidatePath("/publications");
    revalidatePath("/imports");
    if (result.missing.length > 0) redirect(`/import?batch=${result.batchId}&gap=1`);
    const note = sheet.truncated ? "&notice=" + encodeURIComponent("只读了前 2000 条，其余未导入") : "";
    redirect(`/imports/${result.batchId}${note ? `?${note.slice(1)}` : ""}`);
  } catch (error) {
    rethrowRedirect(error);
    back(error instanceof Error ? error.message : "导入失败", `&base=${encodeURIComponent(appToken)}&table=${encodeURIComponent(tableId)}`);
  }
}
