import Link from "next/link";
import { prisma } from "@/lib/db";
import { sourceLabel } from "@/lib/platforms";
import { one, StateBadge } from "@/components/stage2-ui";
import { PageHeader } from "@/components/page-header";

const QUEUES = [
  { key: "", label: "全部" },
  { key: "inbox", label: "待分配" },
  { key: "draft", label: "草稿" },
  { key: "review", label: "待审核" },
  { key: "ready", label: "发布就绪" },
] as const;

export default async function ContentQueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const queue = one(params.queue);
  const where =
    queue === "review"
      ? { deletedAt: null, status: "pending_review" }
      : queue === "inbox" || queue === "draft" || queue === "ready"
        ? { deletedAt: null, status: queue }
        : { deletedAt: null };
  const items = await prisma.contentItem.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    take: 50,
    include: {
      _count: { select: { publications: true, versions: true, targets: true, assetLinks: true } },
    },
  });

  return (
    <div>
      <PageHeader
        eyebrow="内容"
        title={
          queue === "review" ? "待审核内容" : queue === "inbox" ? "待分配内容" : queue === "ready" ? "发布就绪" : "内容档案"
        }
        description="内容、文案版本、目标账号和发布记录分开存。发布就绪只是审核通过，不代表已发布；系统不自动发布。"
      />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {QUEUES.map((item) => (
          <Link
            key={item.key}
            href={item.key ? `/content?queue=${item.key}` : "/content"}
            className={`rounded-lg px-3 py-1.5 ${
              queue === item.key ? "bg-primary text-primary-foreground" : "bg-card ring-1 ring-foreground/10 hover:ring-primary/40"
            }`}
          >
            {item.label}
          </Link>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="px-3 py-2">标题</th>
              <th className="px-3 py-2">状态</th>
              <th className="px-3 py-2">来源</th>
              <th className="px-3 py-2">版本</th>
              <th className="px-3 py-2">目标账号</th>
              <th className="px-3 py-2">素材</th>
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
                <td className="px-3 py-2"><StateBadge status={item.status} /></td>
                <td className="px-3 py-2">{sourceLabel(item.sourceType)}</td>
                <td className="px-3 py-2">{item._count.versions}</td>
                <td className="px-3 py-2">{item._count.targets}</td>
                <td className="px-3 py-2">{item._count.assetLinks}</td>
                <td className="px-3 py-2">{item._count.publications}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 ? (
          <p className="px-3 py-8 text-sm text-muted-foreground">这个筛选下还没有内容。</p>
        ) : null}
      </div>
    </div>
  );
}
