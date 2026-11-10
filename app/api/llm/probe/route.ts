import { NextResponse } from "next/server";
import { runAllProbes } from "@/lib/llm/diagnostics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 真实调用四个通道各一次。鉴权由 proxy.ts 统一处理，未登录直接 401。 */
export async function POST() {
  const report = await runAllProbes();
  return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  return NextResponse.json({ error: "请用 POST 触发模型体检" }, { status: 405 });
}
