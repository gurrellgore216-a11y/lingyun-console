import Link from "next/link";
import { formatShanghai } from "@/lib/dates";
import { readMetricMap } from "@/lib/metrics";
import { sourceLabel, type PlatformCode } from "@/lib/platforms";
import { MetricValue } from "@/components/metric-value";
import { PlatformBadge } from "@/components/platform-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type PublicationRow = {
  id: string;
  title: string | null;
  publishedAt: Date;
  updatedAt: Date;
  sourceType: string;
  platformPostId: string | null;
  content: { title: string };
  account: {
    id: string;
    displayName: string;
    platform: string;
    group: { name: string };
  };
  metrics: { metrics: unknown; capturedAt: Date }[];
};

export function PublicationTable({ rows, empty }: { rows: PublicationRow[]; empty: string }) {
  if (rows.length === 0) {
    return (
      <p className="rounded-xl bg-card px-4 py-10 text-sm text-muted-foreground ring-1 ring-foreground/10">
        {empty}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>作品</TableHead>
            <TableHead>账号</TableHead>
            <TableHead>发布时间</TableHead>
            <TableHead className="text-right">播放</TableHead>
            <TableHead className="text-right">点赞</TableHead>
            <TableHead className="text-right">评论</TableHead>
            <TableHead className="text-right">分享</TableHead>
            <TableHead className="text-right">完播</TableHead>
            <TableHead>来源</TableHead>
            <TableHead>记录更新</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const latest = row.metrics[0];
            const map = latest ? readMetricMap(latest.metrics) : null;
            const views = map?.view_count;
            const likes = map?.like_count;
            const comments = map?.comment_count;
            const shares = map?.share_count;
            const completion = map?.completion_rate;
            return (
              <TableRow key={row.id}>
                <TableCell className="whitespace-normal">
                  <Link href={`/publications/${row.id}`} className="font-medium hover:underline">
                    {row.title || row.content.title}
                  </Link>
                  <p className="mt-1 text-xs text-muted-foreground">{row.platformPostId || "无平台作品 ID"}</p>
                </TableCell>
                <TableCell>
                  <Link href={`/accounts/${row.account.id}`} className="flex flex-col gap-1">
                    <span>
                      {row.account.group.name} · {row.account.displayName}
                    </span>
                    <PlatformBadge platform={row.account.platform as PlatformCode} />
                  </Link>
                </TableCell>
                <TableCell>{formatShanghai(row.publishedAt)}</TableCell>
                <TableCell className="text-right">
                  {latest ? <MetricValue value={views} field="view_count" /> : <span className="text-muted-foreground">尚无快照</span>}
                </TableCell>
                <TableCell className="text-right">
                  <MetricValue value={likes} field="like_count" />
                </TableCell>
                <TableCell className="text-right">
                  <MetricValue value={comments} field="comment_count" />
                </TableCell>
                <TableCell className="text-right">
                  <MetricValue value={shares} field="share_count" />
                </TableCell>
                <TableCell className="text-right">
                  <MetricValue value={completion} field="completion_rate" />
                </TableCell>
                <TableCell>{sourceLabel(row.sourceType)}</TableCell>
                <TableCell>
                  <span>{formatShanghai(row.updatedAt)}</span>
                  {latest ? (
                    <p className="text-xs text-muted-foreground">采集 {formatShanghai(latest.capturedAt)}</p>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
