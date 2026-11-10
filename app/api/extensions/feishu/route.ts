import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { FeishuError } from "@/lib/feishu/client";
import {
  getFeishuStatus,
  loadBaseTables,
  runFeishuDiagnostics,
  saveAndTestFeishu,
} from "@/lib/feishu/settings";

function statusBody(status: Awaited<ReturnType<typeof getFeishuStatus>>) {
  return {
    connected: status.connected,
    configured: status.configured,
    appId: status.appId,
    status: status.status,
    level: status.level,
    lastError: status.lastError,
    lastCheckedAt: status.lastCheckedAt,
  };
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const [status, diagnostics] = await Promise.all([getFeishuStatus(), runFeishuDiagnostics()]);
  return NextResponse.json({
    ...statusBody(status),
    // level 是实时体检结果，status 是上次测试写进库的结论；两者不一致时以 level 为准。
    level: diagnostics.level,
    connected: diagnostics.level === "connected",
    bases: diagnostics.bases,
    gates: diagnostics.checks.map((check) => ({ id: check.id, state: check.state, detail: check.detail })),
    missingScopes: diagnostics.missingScopes,
    applyUrl: diagnostics.applyUrl,
  });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    appId?: string;
    appSecret?: string;
    appToken?: string;
  };
  try {
    if (body.action === "save_and_test") {
      const result = await saveAndTestFeishu({
        appId: body.appId ?? "",
        appSecret: body.appSecret?.trim() ? body.appSecret : null,
        userId: session.id,
      });
      return NextResponse.json({
        ok: true,
        ...statusBody(result),
        level: result.diagnostics.level,
        connected: result.connected,
        bases: result.diagnostics.bases,
        gates: result.diagnostics.checks,
        missingScopes: result.diagnostics.missingScopes,
        applyUrl: result.diagnostics.applyUrl,
      });
    }
    if (body.action === "list_tables") {
      if (!body.appToken) throw new FeishuError("缺少 appToken");
      const tables = await loadBaseTables(body.appToken);
      return NextResponse.json({ ok: true, tables });
    }
    const [status, diagnostics] = await Promise.all([getFeishuStatus(), runFeishuDiagnostics()]);
    if (!status.configured) {
      return NextResponse.json({ ok: false, error: "还没有填写飞书凭证" }, { status: 400 });
    }
    // 列 Base 失败不再让整个请求 400：凭证可能是好的，只是权限没发布。
    return NextResponse.json({
      ok: true,
      ...statusBody(status),
      level: diagnostics.level,
      connected: diagnostics.level === "connected",
      bases: diagnostics.bases,
      warning: diagnostics.level === "connected" ? null : diagnostics.rawError || null,
    });
  } catch (error) {
    const message = error instanceof FeishuError || error instanceof Error ? error.message : "连接失败";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
