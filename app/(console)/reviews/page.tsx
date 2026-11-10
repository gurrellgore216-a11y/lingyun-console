import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatShanghai } from "@/lib/dates";
import { submitReviewAction } from "@/lib/actions/stage2";
import { Notice, one, StateBadge } from "@/components/stage2-ui";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const RESULT_LABEL: Record<string, string> = {
  approved: "通过，发布就绪",
  changes_requested: "退回修改",
  rejected: "否决",
};

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const [pending, ready, history] = await Promise.all([
    prisma.contentItem.findMany({
      where: { status: "pending_review", deletedAt: null },
      orderBy: { updatedAt: "asc" },
      take: 30,
      include: {
        targets: { include: { account: { include: { profile: true, group: true } } } },
        versions: { orderBy: { versionNo: "desc" }, take: 1 },
        _count: { select: { reviews: true } },
      },
    }),
    prisma.contentItem.findMany({
      where: { status: "ready", deletedAt: null },
      orderBy: { updatedAt: "desc" },
      take: 10,
      include: { targets: { include: { account: true } } },
    }),
    prisma.review.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
      include: { content: { select: { id: true, title: true } } },
    }),
  ]);

  return (
    <div>
      <PageHeader
        eyebrow="阶段 2 · 审核"
        title="人工终审台"
        description="系统不自动打分。分数由人填，系统只按目标账号的评分门槛拦截：低于门槛一律退回，不能变成发布就绪。发布就绪也不是发布，系统不自动发布。"
      />
      <Notice ok={one(params.ok)} error={one(params.error)} />
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 lg:col-span-3">
          <h2 className="font-medium">待终审（{pending.length}）</h2>
          {pending.length === 0 ? (
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              现在没有待终审内容。先在内容档案里把草稿「提交审核」，或让外部工具带账号提交。
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {pending.map((item) => {
                const thresholds = item.targets.map((target) => target.account.profile?.scoreThreshold ?? 85);
                const threshold = thresholds.length > 0 ? Math.max(...thresholds) : 85;
                const accounts = item.targets
                  .map((target) => `${target.account.group.name} · ${target.account.displayName}`)
                  .join("、");
                return (
                  <li key={item.id} className="rounded-lg bg-background p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <Link href={`/content/${item.id}`} className="text-sm font-medium hover:underline">
                          {item.title}
                        </Link>
                        <p className="mt-1 text-xs text-muted-foreground">
                          目标账号 {accounts || "未指派"} · 门槛 {threshold} 分 · 第 {item.versions[0]?.versionNo ?? 0} 版 ·
                          历史审核 {item._count.reviews} 次
                        </p>
                      </div>
                    </div>
                    <form action={submitReviewAction} className="mt-3 grid gap-2 sm:grid-cols-4">
                      <input type="hidden" name="contentId" value={item.id} />
                      <input type="hidden" name="versionId" value={item.versions[0]?.id ?? ""} />
                      <div className="grid gap-1">
                        <Label htmlFor={`score-${item.id}`} className="text-xs">评分</Label>
                        <Input id={`score-${item.id}`} name="score" type="number" min="0" max="100" step="0.01" required />
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor={`decision-${item.id}`} className="text-xs">结论</Label>
                        <NativeSelect id={`decision-${item.id}`} name="decision" defaultValue="approve">
                          <option value="approve">通过</option>
                          <option value="request_changes">要求修改</option>
                          <option value="reject">否决</option>
                        </NativeSelect>
                      </div>
                      <div className="grid gap-1 sm:col-span-2">
                        <Label htmlFor={`comment-${item.id}`} className="text-xs">意见（可选）</Label>
                        <Input id={`comment-${item.id}`} name="comment" placeholder="写清楚要改哪里" />
                      </div>
                      <div className="sm:col-span-4">
                        <Button type="submit" size="sm">提交终审</Button>
                      </div>
                    </form>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <div className="grid gap-4 lg:col-span-2">
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-medium">发布就绪（{ready.length}）</h2>
            {ready.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">还没有内容达标。</p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm">
                {ready.map((item) => (
                  <li key={item.id}>
                    <Link href={`/content/${item.id}`} className="hover:underline">
                      {item.title}
                    </Link>
                    <StateBadge status="ready" />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-medium">审核历史</h2>
            {history.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">还没有审核记录。</p>
            ) : (
              <ul className="mt-3 space-y-2 text-xs">
                {history.map((review) => (
                  <li key={review.id} className="rounded-lg bg-background p-2">
                    <Link href={`/content/${review.contentId}`} className="font-medium hover:underline">
                      {review.content?.title ?? "内容"}
                    </Link>
                    <p className="mt-1 text-muted-foreground">
                      {review.score ? `${String(review.score)} 分` : "未评分"} ·{" "}
                      {RESULT_LABEL[review.result] ?? review.result} · {formatShanghai(review.createdAt)}
                    </p>
                    {review.comment ? (
                      <p className="mt-1 leading-5 text-muted-foreground">{review.comment}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
