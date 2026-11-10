import Link from "next/link";
import { filterQuery, resolveFilters } from "@/lib/filters";
import type { PlatformCode } from "@/lib/platforms";
import { getDashboard } from "@/lib/queries";
import { PageHeader } from "@/components/page-header";
import { PlatformBadge } from "@/components/platform-badge";
import { PublicationTable } from "@/components/publication-table";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = resolveFilters(await searchParams);
  const data = await getDashboard(filters);
  const query = filterQuery(filters);
  const max = Math.max(1, ...data.accounts.map((account) => account.publishCount));
  const cards = [
    {
      label: "管理账号",
      value: data.accountCount,
      href: "/accounts",
      hint: "查看每个平台账号",
    },
    {
      label: "所选日期发布",
      value: data.publishCount,
      href: `/publications${query}`,
      hint: `${filters.from} 至 ${filters.to}`,
    },
    {
      label: "待分配内容",
      value: data.inboxCount,
      href: "/inbox",
      hint: "外部提交但没带账号，等人工指派",
    },
    {
      label: "待人工终审",
      value: data.reviewQueue,
      href: "/reviews",
      hint: "系统不自动打分，按账号门槛拦截",
    },
    {
      label: "发布就绪",
      value: data.readyCount,
      href: "/content?queue=ready",
      hint: "审核通过，仍需人工发布",
    },
    {
      label: "导入失败行",
      value: data.invalidRows,
      href: "/imports?rows=invalid",
      hint: "坏行单独留下，不进作品库",
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="运营总览"
        title="今天在管哪些账号，这个区间发出了什么"
        description="数字都能点进明细。发布数按作品的实际发布时间计算，不是创建或导入的时间。"
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10 transition hover:ring-primary/40"
          >
            <p className="text-sm text-muted-foreground">{card.label}</p>
            <p className="mt-2 font-heading text-4xl">{card.value}</p>
            <p className="mt-2 text-xs text-muted-foreground">{card.hint}</p>
          </Link>
        ))}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 lg:col-span-3">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-medium">各账号发布数</h2>
            <Link href={`/publications${query}`} className="text-xs text-primary hover:underline">
              全部作品
            </Link>
          </div>
          <ul className="space-y-3">
            {data.accounts.map((account) => {
              const accountQuery = filterQuery(filters, { accountId: account.id, page: 1 });
              return (
                <li key={account.id}>
                  <Link href={`/publications${accountQuery}`} className="block">
                    <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <PlatformBadge platform={account.platform as PlatformCode} />
                        <span className="truncate">
                          {account.group.name} · {account.displayName}
                        </span>
                      </span>
                      <span className="font-medium">{account.publishCount}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-secondary">
                      <div
                        className="h-1.5 rounded-full bg-primary"
                        style={{ width: `${(account.publishCount / max) * 100}%` }}
                      />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
          {data.accounts.length === 0 ? (
            <p className="text-sm text-muted-foreground">还没有账号。到账号中心新建，或等待种子数据写入。</p>
          ) : null}
        </section>
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 lg:col-span-2">
          <h2 className="font-medium">这个阶段在做什么</h2>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
            <li>平台自动同步未启用。抖音、视频号、小红书都先靠文件导入和手工补录。</li>
            <li>
              飞书可以测试连接并只读导入一张表。双向同步仍未启用，已入库作品不依赖飞书。
              <Link href="/feishu" className="ml-1 text-primary hover:underline">
                去连接
              </Link>
            </li>
            <li>
              <Link href="/about" className="text-primary hover:underline">
                查看阶段边界
              </Link>
            </li>
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">
            筛选：{filters.from} 至 {filters.to}
            {filters.accountId ? " · 已限定账号" : " · 全部账号"}
          </p>
        </section>
      </div>
      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-medium">最近发布</h2>
          <Link href={`/publications${query}`} className="text-xs text-primary hover:underline">
            按发布时间查看全部
          </Link>
        </div>
        <PublicationTable
          rows={data.recent}
          empty="这个日期范围里没有发布记录。换个区间，或导入一份历史表。"
        />
      </section>
    </div>
  );
}
