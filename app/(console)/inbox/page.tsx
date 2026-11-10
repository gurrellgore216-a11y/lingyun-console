import Link from "next/link";
import { listAccountOptions } from "@/lib/accounts";
import { prisma } from "@/lib/db";
import { formatShanghai } from "@/lib/dates";
import { PLATFORM_LABEL, sourceLabel, type PlatformCode } from "@/lib/platforms";
import { assignInboxAction, submitManualDraftAction } from "@/lib/actions/stage2";
import { Notice, one } from "@/components/stage2-ui";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const [pending, jobs, accounts] = await Promise.all([
    prisma.contentItem.findMany({
      where: { status: "inbox", deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        versions: { orderBy: { versionNo: "desc" }, take: 1 },
        _count: { select: { assetLinks: true } },
      },
    }),
    prisma.externalJob.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
    listAccountOptions(),
  ]);

  return (
    <div>
      <PageHeader
        eyebrow="阶段 2 · 生产"
        title="收件箱：外部交来的内容，先不猜账号"
        description="WorkBuddy、Codex 或脚本只能打统一提交接口。没带账号的内容一律停在待分配，由人在这里指派。同一个 external_task_id 重复提交不会新建内容。"
      />
      <Notice ok={one(params.ok)} error={one(params.error)} />
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 lg:col-span-3">
          <h2 className="font-medium">待分配（{pending.length}）</h2>
          {pending.length === 0 ? (
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              现在没有待分配内容。外部工具提交时没写 account_id，就会落到这里。
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {pending.map((item) => (
                <li key={item.id} className="rounded-lg bg-background p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/content/${item.id}`} className="text-sm font-medium hover:underline">
                        {item.title}
                      </Link>
                      <p className="mt-1 text-xs text-muted-foreground">
                        来源 {sourceLabel(item.sourceType)} · 第 {item.versions[0]?.versionNo ?? 0} 版 ·
                        素材 {item._count.assetLinks} 条 · {formatShanghai(item.createdAt)}
                      </p>
                      {item.versions[0]?.body ? (
                        <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground">
                          {item.versions[0].body.slice(0, 120)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <form action={assignInboxAction} className="mt-3 flex flex-wrap items-end gap-2">
                    <input type="hidden" name="contentId" value={item.id} />
                    <div className="min-w-52 flex-1">
                      <NativeSelect name="accountId" required defaultValue="">
                        <option value="" disabled>
                          指派到账号
                        </option>
                        {accounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.groupName} · {PLATFORM_LABEL[account.platform as PlatformCode]} · {account.displayName}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                    <Button type="submit" size="sm">
                      指派
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
        <div className="grid gap-4 lg:col-span-2">
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-medium">粘贴正文成草稿（Word / 文档 / 脚本）</h2>
            <p className="mt-1 mb-3 text-xs leading-5 text-muted-foreground">
              把 Word 或脚本里的标题、正文粘进来。选账号直接进草稿，不选先进待分配；只入库不自动发布。
            </p>
            <form action={submitManualDraftAction} className="grid gap-2">
              <input
                name="title"
                required
                maxLength={300}
                placeholder="标题（必填）"
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
              <NativeSelect name="accountId" defaultValue="">
                <option value="">不选账号，先进入待分配</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.groupName} · {PLATFORM_LABEL[account.platform as PlatformCode]} · {account.displayName}
                  </option>
                ))}
              </NativeSelect>
              <textarea
                name="scriptText"
                required
                rows={8}
                placeholder="粘贴正文 / 口播稿 / 笔记文案，保留原始措辞，后续再去 AI 腔和体检"
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm leading-6"
              />
              <Button type="submit" size="sm">
                保存为草稿
              </Button>
            </form>
          </section>
          <section className="rounded-xl bg-card p-4 text-sm leading-6 text-muted-foreground ring-1 ring-foreground/10">
            <h2 className="font-medium text-foreground">提交协议</h2>
            <p className="mt-2">
              POST <code className="rounded bg-secondary px-1">/api/extensions/content-intake</code>，带
              <code className="mx-1 rounded bg-secondary px-1">Authorization: Bearer $INTAKE_API_TOKEN</code>。
            </p>
            <p className="mt-2">
              必填 <code className="rounded bg-secondary px-1">external_task_id</code>、<code className="rounded bg-secondary px-1">source_system</code>，
              再加 <code className="rounded bg-secondary px-1">title</code> 或 <code className="rounded bg-secondary px-1">content_id</code>。
              可选 <code className="rounded bg-secondary px-1">account_id</code>、<code className="rounded bg-secondary px-1">script_text</code>、<code className="rounded bg-secondary px-1">asset_refs</code>。
            </p>
            <p className="mt-2">
              带账号 → 草稿；不带账号 → 待分配。外部工具不能直接写业务表。
            </p>
          </section>
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-medium">最近外部提交</h2>
            {jobs.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">还没有外部提交记录。</p>
            ) : (
              <ul className="mt-3 space-y-2 text-xs">
                {jobs.map((job) => (
                  <li key={job.id} className="rounded-lg bg-background p-2">
                    <p className="break-all font-medium">{job.jobId}</p>
                    <p className="mt-1 text-muted-foreground">
                      {job.provider} · {job.status} · {formatShanghai(job.createdAt)}
                    </p>
                    {job.contentId ? (
                      <Link href={`/content/${job.contentId}`} className="text-primary hover:underline">
                        查看内容
                      </Link>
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
