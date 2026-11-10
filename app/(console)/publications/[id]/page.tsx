import Link from "next/link";
import { notFound } from "next/navigation";
import { formatShanghai, shanghaiYmd } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { METRIC_FIELDS, METRIC_LABEL, readMetricMap } from "@/lib/metrics";
import { PLATFORM_LABEL, PUBLICATION_STATUS_LABEL, sourceLabel, type PlatformCode } from "@/lib/platforms";
import { MetricForm } from "@/components/metric-form";
import { ReviewNoteForm } from "@/components/review-note-form";
import { MetricValue } from "@/components/metric-value";
import { PageHeader } from "@/components/page-header";
import { PlatformBadge } from "@/components/platform-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default async function PublicationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const publication = await prisma.publication.findFirst({
    where: { id, deletedAt: null },
    include: {
      account: { include: { group: true } },
      content: true,
      version: true,
      metrics: { orderBy: { capturedAt: "desc" } },
    },
  });
  if (!publication) notFound();
  const siblings = await prisma.publication.findMany({
    where: { contentId: publication.contentId, deletedAt: null, id: { not: publication.id } },
    include: { account: true },
    orderBy: { publishedAt: "asc" },
  });
  const latest = publication.metrics[0];

  return (
    <div>
      <PageHeader
        eyebrow="发布记录"
        title={publication.title || publication.content.title}
        description="内容、版本和这次平台发布是三条记录。指标只追加，不覆盖。"
      />
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <div className="flex flex-wrap items-center gap-2">
              <PlatformBadge platform={publication.account.platform as PlatformCode} />
              <Link href={`/accounts/${publication.accountId}`} className="text-sm hover:underline">
                {publication.account.group.name} · {publication.account.displayName}
              </Link>
              <span className="text-xs text-muted-foreground">
                {PUBLICATION_STATUS_LABEL[publication.status] ?? publication.status}
              </span>
            </div>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">发布时间</dt>
                <dd>{formatShanghai(publication.publishedAt)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">来源 / 记录更新</dt>
                <dd>
                  {sourceLabel(publication.sourceType)} · {formatShanghai(publication.updatedAt)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">平台作品 ID</dt>
                <dd>{publication.platformPostId || "未提供"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">作品链接</dt>
                <dd>
                  {publication.postUrl ? (
                    <a href={publication.postUrl} className="break-all text-primary hover:underline" target="_blank" rel="noreferrer">
                      {publication.postUrl}
                    </a>
                  ) : (
                    "未提供"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">内容 ID</dt>
                <dd>
                  <Link href={`/content/${publication.contentId}`} className="text-primary hover:underline">
                    {publication.contentId.slice(0, 8)}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">版本</dt>
                <dd>第 {publication.version.versionNo} 版</dd>
              </div>
            </dl>
          </section>
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-medium">文案</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6">
              {publication.version.body || "这一版没有正文。"}
            </p>
          </section>
          {siblings.length > 0 ? (
            <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
              <h2 className="font-medium">同一内容的其他发布</h2>
              <ul className="mt-2 space-y-2 text-sm">
                {siblings.map((item) => (
                  <li key={item.id}>
                    <Link href={`/publications/${item.id}`} className="hover:underline">
                      {PLATFORM_LABEL[item.account.platform as PlatformCode]} · {item.account.displayName} ·{" "}
                      {formatShanghai(item.publishedAt)}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section className="rounded-xl bg-card ring-1 ring-foreground/10">
            <div className="flex items-center justify-between px-4 py-3">
              <h2 className="font-medium">指标快照</h2>
              {latest ? (
                <p className="text-xs text-muted-foreground">最新采集 {formatShanghai(latest.capturedAt)}</p>
              ) : (
                <p className="text-xs text-muted-foreground">还没有快照</p>
              )}
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>统计日</TableHead>
                  <TableHead>采集时间</TableHead>
                  <TableHead>来源</TableHead>
                  {METRIC_FIELDS.map((field) => (
                    <TableHead key={field}>{METRIC_LABEL[field].replace("（秒）", "").replace("（%）", "")}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {publication.metrics.map((snapshot) => {
                  const metrics = readMetricMap(snapshot.metrics);
                  return (
                    <TableRow key={snapshot.id}>
                      <TableCell>{shanghaiYmd(snapshot.metricAsOf)}</TableCell>
                      <TableCell>{formatShanghai(snapshot.capturedAt)}</TableCell>
                      <TableCell>{snapshot.metricSource}</TableCell>
                      {METRIC_FIELDS.map((field) => (
                        <TableCell key={field}>
                          <MetricValue value={metrics[field]} field={field} />
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {publication.metrics.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted-foreground">还没有指标。空着不代表 0。</p>
            ) : null}
          </section>
        </div>
        <div className="space-y-4 lg:col-span-2">
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-medium">手工补录快照</h2>
            <p className="mt-1 mb-3 text-xs leading-5 text-muted-foreground">
              从后台导出或口头核对的数字写在这里。旧快照保留，用来对照，不会被这次提交盖掉。
            </p>
            <MetricForm publicationId={publication.id} />
          </section>
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-medium">复盘笔记</h2>
            <p className="mt-1 mb-3 text-xs leading-5 text-muted-foreground">
              对着这条的指标写结论：哪里做对、哪段偏弱、下次选题和开头怎么调。笔记和历史文案、指标快照分开存。
            </p>
            <ReviewNoteForm publicationId={publication.id} initialNote={publication.reviewNote} />
          </section>
        </div>
      </div>
    </div>
  );
}
