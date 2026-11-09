import Link from "next/link";
import { formatShanghai } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/page-header";

const BATCH_LABEL: Record<string, string> = {
  uploaded: "待映射",
  validated: "待确认",
  committed: "已写入",
  partial: "部分写入",
  failed: "失败",
};

export default async function ImportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const focus = Array.isArray(params.rows) ? params.rows[0] : params.rows;
  const [batches, failedRows] = await Promise.all([
    prisma.importBatch.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    focus === "invalid"
      ? prisma.importRow.findMany({
          where: { status: "invalid" },
          include: { batch: true },
          orderBy: { createdAt: "desc" },
          take: 50,
        })
      : Promise.resolve([]),
  ]);

  return (
    <div>
      <PageHeader
        eyebrow="导入记录"
        title="每次导入都留着批次"
        description="失败行可以导出后改完再传。已经成功的作品按平台作品 ID 或链接识别，再次导入不会复制。"
        action={
          <Link href="/import" className="text-sm text-primary hover:underline">
            新建导入
          </Link>
        }
      />
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="px-3 py-2">时间</th>
              <th className="px-3 py-2">文件</th>
              <th className="px-3 py-2">状态</th>
              <th className="px-3 py-2">新建</th>
              <th className="px-3 py-2">重复</th>
              <th className="px-3 py-2">失败</th>
            </tr>
          </thead>
          <tbody>
            {batches.map((batch) => (
              <tr key={batch.id} className="border-b border-border/70">
                <td className="px-3 py-2 whitespace-nowrap">{formatShanghai(batch.createdAt)}</td>
                <td className="px-3 py-2">
                  <Link href={`/imports/${batch.id}`} className="hover:underline">
                    {batch.sourceFile}
                  </Link>
                </td>
                <td className="px-3 py-2">{BATCH_LABEL[batch.status] ?? batch.status}</td>
                <td className="px-3 py-2">{batch.committedRows}</td>
                <td className="px-3 py-2">{batch.duplicateRows}</td>
                <td className="px-3 py-2">{batch.failedRows}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {batches.length === 0 ? <p className="px-3 py-8 text-sm text-muted-foreground">还没有导入。</p> : null}
      </div>
      {focus === "invalid" ? (
        <section className="mt-6">
          <h2 className="mb-3 font-medium">最近的失败行</h2>
          <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">批次</th>
                  <th className="px-3 py-2">行</th>
                  <th className="px-3 py-2">原因</th>
                </tr>
              </thead>
              <tbody>
                {failedRows.map((row) => (
                  <tr key={row.id} className="border-b border-border/70">
                    <td className="px-3 py-2">
                      <Link href={`/imports/${row.batchId}`} className="hover:underline">
                        {row.batch.sourceFile}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{row.rowNo}</td>
                    <td className="px-3 py-2 text-muted-foreground">{row.errorDetail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {failedRows.length === 0 ? (
              <p className="px-3 py-8 text-sm text-muted-foreground">没有失败行。</p>
            ) : null}
          </div>
        </section>
      ) : (
        <p className="mt-4 text-sm">
          <Link href="/imports?rows=invalid" className="text-primary hover:underline">
            只看失败行
          </Link>
        </p>
      )}
    </div>
  );
}
