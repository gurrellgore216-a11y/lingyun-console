import Link from "next/link";
import { notFound } from "next/navigation";
import { filterQuery, resolveFilters } from "@/lib/filters";
import { prisma } from "@/lib/db";
import { listPublications } from "@/lib/queries";
import { ACCOUNT_STATUS_LABEL, PLATFORM_LABEL, type PlatformCode } from "@/lib/platforms";
import { AccountSettingsForm } from "@/components/account-forms";
import { PageHeader } from "@/components/page-header";
import { PlatformBadge } from "@/components/platform-badge";
import { PublicationTable } from "@/components/publication-table";

function asText(value: unknown, key: string): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const cell = (value as Record<string, unknown>)[key];
  return typeof cell === "string" ? cell : "";
}

export default async function AccountDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const filters = resolveFilters(await searchParams);
  const account = await prisma.platformAccount.findFirst({
    where: { id, deletedAt: null },
    include: { group: true, profile: true },
  });
  if (!account) notFound();
  const list = await listPublications(filters, account.id);
  const profile = account.profile;

  return (
    <div>
      <PageHeader
        eyebrow={account.group.name}
        title={account.displayName}
        description="这里只列出这个账号在所选日期实际发布的作品。同名的其他平台账号不会混进来。"
        action={
          <Link href={`/publications${filterQuery(filters, { accountId: account.id, page: 1 })}`} className="text-sm text-primary hover:underline">
            在作品列表中打开
          </Link>
        }
      />
      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm">
        <PlatformBadge platform={account.platform as PlatformCode} />
        <span>{PLATFORM_LABEL[account.platform as PlatformCode]}</span>
        <span className="text-muted-foreground">{ACCOUNT_STATUS_LABEL[account.status] ?? account.status}</span>
        <span className="text-muted-foreground">平台 ID {account.platformUid || "未填"}</span>
        <span className="text-muted-foreground">内部 ID {account.id.slice(0, 8)}</span>
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="lg:col-span-3">
          <h2 className="mb-3 font-medium">
            作品 · {filters.from} 至 {filters.to} · {list.total} 条
          </h2>
          <PublicationTable rows={list.rows} empty="这个账号在所选发布日期里没有作品。" />
        </section>
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 lg:col-span-2">
          <h2 className="mb-1 font-medium">账号设置</h2>
          <p className="mb-3 text-xs leading-5 text-muted-foreground">
            数据趋势、生产计划和爆款资产留到后续阶段。质量门槛先存在这里，阶段 2 的审核才会用它。
          </p>
          <AccountSettingsForm
            account={{
              id: account.id,
              displayName: account.displayName,
              platformUid: account.platformUid,
              profileUrl: account.profileUrl,
              status: account.status,
              positioning: profile?.positioning ?? "",
              audience: asText(profile?.audience, "description"),
              pillars: asText(profile?.contentRules, "pillars"),
              tone: asText(profile?.writingRules, "tone"),
              wordCount: asText(profile?.writingRules, "wordCount"),
              scoreThreshold: profile?.scoreThreshold ?? 85,
            }}
          />
        </section>
      </div>
    </div>
  );
}
