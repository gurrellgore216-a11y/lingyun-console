import Link from "next/link";
import { notFound } from "next/navigation";
import { formatShanghai } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/page-header";

const ROW_LABEL: Record<string, string> = {
  ready: "待写入",
  invalid: "失败",
  duplicate: "重复",
  inserted: "已新建",
  metrics_appended: "已追加指标",
  failed: "写入出错",
};

export default async function ImportDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const status = typeof query.status === "string" ? query.status : "";
  const batch = await prisma.importBatch.findUnique({ where: { id } });
  if (!batch) notFound();
  const rows = await prisma.importRow.findMany({
    where: { batchId: id, ...(status ? { status } : {}) },
    orderBy: { rowNo: "asc" },
    take: 200,
  });

  return (
    <div>
      <PageHeader
        eyebrow="导入批次"
        title={batch.sourceFile}
        description={`${formatShanghai(batch.createdAt)} · 新建 ${batch.committedRows} · 重复 ${batch.duplicateRows} · 失败 ${batch.failedRows}`}
        action={
          <a href={`/api/imports/${batch.id}/errors`} className="text-sm text-primary hover:underline">
            下载失败行
          </a>
        }
      />
      <p className="mb-4 text-sm text-muted-foreground">
        文件指纹 {batch.fileSha256.slice(0, 12)}。修正失败行后重新上传整表即可，已入库的作品会被识别为重复。
      </p>
      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        {["", "inserted", "duplicate", "metrics_appended", "invalid", "failed"].map((item) => (
          <Link
            key={item || "all"}
            href={item ? `/imports/${id}?status=${item}` : `/imports/${id}`}
            className={`rounded-full px-2 py-1 ${status === item ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
          >
            {item ? ROW_LABEL[item] : "全部"}
          </Link>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="px-3 py-2">行</th>
              <th className="px-3 py-2">结果</th>
              <th className="px-3 py-2">说明</th>
              <th className="px-3 py-2">作品</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-border/70">
                <td className="px-3 py-2">{row.rowNo}</td>
                <td className="px-3 py-2">{ROW_LABEL[row.status] ?? row.status}</td>
                <td className="px-3 py-2 text-muted-foreground">{row.errorDetail || row.errorCode || "—"}</td>
                <td className="px-3 py-2">
                  {row.recordRef ? (
                    <Link href={`/publications/${row.recordRef}`} className="text-primary hover:underline">
                      打开
                    </Link>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="px-3 py-8 text-sm text-muted-foreground">没有这类行。</p> : null}
      </div>
    </div>
  );
}
