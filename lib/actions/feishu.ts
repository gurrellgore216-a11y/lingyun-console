"use server";

import Papa from "papaparse";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { FeishuError } from "@/lib/feishu/client";
import {
  getFeishuTableName,
  loadBitable,
  saveAndTestFeishu,
} from "@/lib/feishu/settings";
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
  let level = "unconfigured";
  let connected = false;
  try {
    const result = await saveAndTestFeishu({
      appId,
      appSecret: appSecret || null,
      userId: user.id,
    });
    level = result.diagnostics.level;
    connected = result.connected;
  } catch (error) {
    back(error instanceof Error ? error.message : "连接失败");
  }
  await writeAudit({
    actorId: user.id,
    action: "feishu_connect",
    entityType: "integration_setting",
    entityId: "feishu",
    changedFields: { appId: appId.trim(), level, connected },
  });
  revalidatePath("/feishu");
  revalidatePath("/");
  // 不再用 ok=1 表示成功：页面按实时体检结果自己判断，URL 参数说了不算。
  redirect("/feishu?checked=1");
}

export async function importFeishuTableAction(formData: FormData) {
  const user = await requireUser();
  const accountId = String(formData.get("accountId") ?? "").trim();
  const appToken = String(formData.get("appToken") ?? "").trim();
  const tableId = String(formData.get("tableId") ?? "").trim();
  if (!accountId) back("请选择要导入的账号", `&base=${encodeURIComponent(appToken)}`);
  if (!appToken || !tableId) back("请选择一个多维表格");
  try {
    // 表名以服务端查到的为准：下拉框切换后旧版隐藏域不会跟着变，批次名会张冠李戴。
    const tableName = (await getFeishuTableName(appToken, tableId)) || tableId;
    const sheet = await loadBitable(appToken, tableId);
    if (sheet.headers.length === 0) throw new FeishuError("这张表没有字段");
    if (sheet.rows.length === 0) throw new FeishuError("这张表没有记录");
    const csv = Papa.unparse({
      fields: sheet.headers,
      data: sheet.rows.map((row) => sheet.headers.map((header) => row.cells[header] ?? "")),
    });
    const result = await quickImport({
      buffer: Buffer.from(`\uFEFF${csv}`, "utf8"),
      filename: `飞书-${tableName}.csv`,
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
        tableName,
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
    const raw = error instanceof Error ? error.message : "导入失败";
    const hint =
      error instanceof FeishuError && (error.code === 99991672 || error.scopes.length > 0)
        ? "（这是飞书 API 权限未开通，请按本页体检卡开通权限并发布版本）"
        : "";
    back(raw + hint, `&base=${encodeURIComponent(appToken)}&table=${encodeURIComponent(tableId)}`);
  }
}
