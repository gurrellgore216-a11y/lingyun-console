import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { ImportFileError } from "@/lib/import/parse";
import { createBatchFromUpload } from "@/lib/import/service";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "请选择文件" }, { status: 400 });
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const batch = await createBatchFromUpload({
      buffer,
      filename: file.name || "upload.csv",
      userId: session.id,
    });
    return NextResponse.json({ batchId: batch.id });
  } catch (error) {
    const message = error instanceof ImportFileError ? error.message : "文件没有读出来";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
