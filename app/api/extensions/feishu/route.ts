import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { FeishuError } from "@/lib/feishu/client";
import { getFeishuStatus, loadBaseTables, loadVisibleBases, saveAndTestFeishu } from "@/lib/feishu/settings";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const status = await getFeishuStatus();
  return NextResponse.json({
    connected: status.connected,
    configured: status.configured,
    appId: status.appId,
    status: status.status,
    lastError: status.lastError,
    lastCheckedAt: status.lastCheckedAt,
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
      const status = await saveAndTestFeishu({
        appId: body.appId ?? "",
        appSecret: body.appSecret?.trim() ? body.appSecret : null,
        userId: session.id,
      });
      const bases = await loadVisibleBases();
      return NextResponse.json({ ok: true, status, bases });
    }
    if (body.action === "list_tables") {
      if (!body.appToken) throw new FeishuError("缺少 appToken");
      const tables = await loadBaseTables(body.appToken);
      return NextResponse.json({ ok: true, tables });
    }
    const status = await getFeishuStatus();
    if (!status.configured) {
      return NextResponse.json({ ok: false, error: "还没有填写飞书凭证" }, { status: 400 });
    }
    const bases = await loadVisibleBases();
    return NextResponse.json({ ok: true, status, bases });
  } catch (error) {
    const message = error instanceof FeishuError || error instanceof Error ? error.message : "连接失败";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
