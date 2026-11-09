import Link from "next/link";
import { prisma } from "@/lib/db";
import { CONTENT_STATUS_LABEL } from "@/lib/platforms";
import { PageHeader } from "@/components/page-header";

export default async function ContentQueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const queue = typeof params.queue === "string" ? params.queue : "";
  const where =
    queue === "review"
      ? { deletedAt: null, status: { in: ["draft", "pending_review"] } }
      : { deletedAt: null };
  const items = await prisma.contentItem.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    take: 50,
    include: { _count: { select: { publications: true, versions: true } } },
  });

  return (
    <div>
      <PageHeader
        eyebrow="内容"
        title={queue === "review" ? "待审核内容" : "内容档案"}
        description="阶段 1 的历史导入和手工登记会直接记成已发布。审核退回、评分门槛和收件箱在阶段 2。"
      />
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="px-3 py-2">标题</th>
              <th className="px-3 py-2">状态</th>
              <th className="px-3 py-2">版本</th>
              <th className="px-3 py-2">发布</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-b border-border/70">
                <td className="px-3 py-2">
                  <Link href={`/content/${item.id}`} className="hover:underline">
                    {item.title}
                  </Link>
                </td>
                <td className="px-3 py-2">{CONTENT_STATUS_LABEL[item.status] ?? item.status}</td>
                <td className="px-3 py-2">{item._count.versions}</td>
                <td className="px-3 py-2">{item._count.publications}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 ? (
          <p className="px-3 py-8 text-sm text-muted-foreground">
            {queue === "review" ? "现在没有待审核内容。" : "还没有内容。"}
          </p>
        ) : null}
      </div>
    </div>
  );
}
