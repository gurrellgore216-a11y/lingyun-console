import Link from "next/link";
import { listAccountOptions } from "@/lib/accounts";
import { filterQuery, resolveFilters } from "@/lib/filters";
import { listPublications } from "@/lib/queries";
import { PageHeader } from "@/components/page-header";
import { PublicationForm } from "@/components/publication-form";
import { PublicationTable } from "@/components/publication-table";

export default async function PublicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = resolveFilters(await searchParams);
  const [list, accounts] = await Promise.all([listPublications(filters), listAccountOptions()]);
  const prev = filterQuery(filters, { page: Math.max(1, filters.page - 1) });
  const next = filterQuery(filters, { page: filters.page + 1 });

  return (
    <div>
      <PageHeader
        eyebrow="作品列表"
        title={`${list.total} 条发布`}
        description={`按发布时间筛选：${filters.from} 至 ${filters.to}。同一天创建但没在这天发布的作品不会出现。`}
      />
      <details className="mb-4 rounded-xl bg-card ring-1 ring-foreground/10">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium">登记一条已经发出的作品</summary>
        <div className="border-t border-border px-4 py-4">
          <PublicationForm accounts={accounts} />
        </div>
      </details>
      <PublicationTable rows={list.rows} empty="没有符合条件的发布。放宽日期，或换一个账号。" />
      <div className="mt-4 flex items-center justify-between text-sm">
        <p className="text-muted-foreground">
          第 {filters.page} / {list.pages} 页
        </p>
        <div className="flex gap-3">
          {filters.page > 1 ? (
            <Link href={`/publications${prev}`} className="text-primary hover:underline">
              上一页
            </Link>
          ) : null}
          {filters.page < list.pages ? (
            <Link href={`/publications${next}`} className="text-primary hover:underline">
              下一页
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
