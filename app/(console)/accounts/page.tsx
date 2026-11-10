import Link from "next/link";
import { prisma } from "@/lib/db";
import { PLATFORM_LABEL, type PlatformCode, ACCOUNT_STATUS_LABEL } from "@/lib/platforms";
import { AccountForm, GroupForm } from "@/components/account-forms";
import { BulkAccountForm } from "@/components/bulk-account-form";
import { PageHeader } from "@/components/page-header";
import { PlatformBadge } from "@/components/platform-badge";

export default async function AccountsPage() {
  const groups = await prisma.accountGroup.findMany({
    where: { deletedAt: null },
    include: {
      accounts: {
        where: { deletedAt: null },
        include: { profile: true, _count: { select: { publications: { where: { deletedAt: null } } } } },
        orderBy: { platform: "asc" },
      },
    },
    orderBy: { name: "asc" },
  });

  return (
    <div>
      <PageHeader
        eyebrow="账号中心"
        title={`${groups.reduce((sum, group) => sum + group.accounts.length, 0)} 个平台账号`}
        description="一个内容品牌可以有多个平台账号。展示名称可以重名，认账号靠内部 ID 和平台账号 ID，不靠名字。"
      />
      <div className="grid gap-4">
        {groups.map((group) => (
          <section key={group.id} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-heading text-xl">{group.name}</h2>
                <p className="text-xs text-muted-foreground">
                  {group.category}
                  {group.description ? ` · ${group.description}` : ""}
                </p>
              </div>
              <p className="text-xs text-muted-foreground">{group.accounts.length} 个账号</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {group.accounts.map((account) => (
                <Link
                  key={account.id}
                  href={`/accounts/${account.id}`}
                  className="rounded-lg border border-border bg-background p-3 hover:border-primary/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <PlatformBadge platform={account.platform as PlatformCode} />
                    <span className="text-xs text-muted-foreground">
                      {ACCOUNT_STATUS_LABEL[account.status] ?? account.status}
                    </span>
                  </div>
                  <p className="mt-2 font-medium">{account.displayName}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {PLATFORM_LABEL[account.platform as PlatformCode]} · {account.platformUid || "未填平台 ID"}
                  </p>
                  <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                    {account.profile?.positioning || "还没写账号定位"}
                  </p>
                  <p className="mt-3 text-sm">
                    <span className="font-heading text-2xl">{account._count.publications}</span>
                    <span className="ml-1 text-xs text-muted-foreground">条发布</span>
                  </p>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="mb-3 font-medium">新建账号组</h2>
          <GroupForm />
        </section>
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="mb-3 font-medium">新建平台账号</h2>
          <AccountForm groups={groups.map((group) => ({ id: group.id, name: group.name }))} />
        </section>
      </div>
      <section className="mt-6 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="mb-3 font-medium">批量建档（粘贴表格行）</h2>
        <BulkAccountForm />
      </section>
    </div>
  );
}
