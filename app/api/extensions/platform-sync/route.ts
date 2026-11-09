import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error: "平台自动回收属于阶段 3，尚未启用",
      detail: "当前只接受文件导入和手工补录，不会登录平台或抓取。",
    },
    { status: 501 },
  );
}
