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
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>作品</TableHead>
            <TableHead>账号</TableHead>
            <TableHead>发布时间</TableHead>
            <TableHead>播放</TableHead>
            <TableHead>来源</TableHead>
            <TableHead>记录更新</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const latest = row.metrics[0];
            const views = latest ? readMetricMap(latest.metrics).view_count : undefined;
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
                <TableCell>
                  {latest ? (
                    <MetricValue value={views} field="view_count" />
                  ) : (
                    <span className="text-muted-foreground">尚无快照</span>
                  )}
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
