import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { hasValidIntakeToken } from "@/lib/stage2/api-token";
import { IntakeError, intakeContent } from "@/lib/stage2/intake";

/**
 * 阶段 2 统一提交协议。
 * 外部工具（WorkBuddy / Codex / 手工脚本）只能走这里，不能直接写业务表。
 * 身份：Authorization: Bearer $INTAKE_API_TOKEN，或已登录的会话 Cookie。
 * 幂等：同一个 source_system + external_task_id 重复提交，返回第一次的结果。
 */
export async function POST(request: Request) {
  const machine = hasValidIntakeToken(request);
  const session = machine ? null : await getSession();
  if (!machine && !session) {
    return NextResponse.json(
      { ok: false, error: "未授权。带 Authorization: Bearer 收件箱令牌，或先登录工作台。" },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "请求体不是有效 JSON" }, { status: 400 });
  }

  try {
    const result = await intakeContent(body, session?.id ?? null);
    return NextResponse.json({ ok: true, ...result }, { status: result.duplicated ? 200 : 201 });
  } catch (error) {
    if (error instanceof IntakeError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    }
    console.error("[content-intake]", error);
    return NextResponse.json({ ok: false, error: "内容收件失败，请查看服务端日志" }, { status: 500 });
  }
}
