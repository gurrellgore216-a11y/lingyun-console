import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const { id } = await context.params;
  const rows = await prisma.importRow.findMany({
    where: { batchId: id, status: { in: ["invalid", "failed"] } },
    orderBy: { rowNo: "asc" },
  });
  const lines = ["行号,错误,原始数据"];
  for (const row of rows) {
    lines.push(
      [String(row.rowNo), row.errorDetail || row.errorCode || "", JSON.stringify(row.rawData)]
        .map(csvCell)
        .join(","),
    );
  }
  return new NextResponse(`\uFEFF${lines.join("\n")}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="import-${id.slice(0, 8)}-errors.csv"`,
    },
  });
}
