import Link from "next/link";
import { notFound } from "next/navigation";
import { listAccountOptions } from "@/lib/accounts";
import { formatShanghai } from "@/lib/dates";
import { prisma } from "@/lib/db";
import {
  ASSET_ROLE_LABEL,
  PLATFORM_LABEL,
  sourceLabel,
  type PlatformCode,
} from "@/lib/platforms";
import {
  addVersionAction,
  assignInboxAction,
  submitForReviewAction,
} from "@/lib/actions/stage2";
import { Notice, one, StateBadge } from "@/components/stage2-ui";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export default async function ContentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const [content, accounts] = await Promise.all([
    prisma.contentItem.findFirst({
      where: { id, deletedAt: null },
      include: {
        topic: true,
        versions: { orderBy: { versionNo: "asc" } },
        publications: {
          where: { deletedAt: null },
          include: { account: true },
          orderBy: { publishedAt: "asc" },
        },
        targets: { include: { account: { include: { group: true, profile: true } } } },
        assetLinks: { include: { asset: true, version: { select: { versionNo: true } } }, orderBy: { createdAt: "desc" } },
        reviews: { orderBy: { createdAt: "desc" }, take: 10 },
      },
    }),
    listAccountOptions(),
  ]);
  if (!content) notFound();
  const threshold = content.targets.length
    ? Math.max(...content.targets.map((target) => target.account.profile?.scoreThreshold ?? 85))
    : 85;

  return (
    <div>
      <PageHeader
        eyebrow="内容档案"
        title={content.title}
        description={`来源 ${sourceLabel(content.sourceType)} · 内容 ID ${content.id}${content.topic ? ` · 选题「${content.topic.title}」` : ""}`}
        action={<StateBadge status={content.status} />}
      />
      <Notice ok={one(query.ok)} error={one(query.error)} />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">文案版本（{content.versions.length}）</h2>
          <ol className="mt-3 space-y-3">
            {content.versions.map((version) => (
              <li key={version.id} className="rounded-lg bg-background p-3 text-sm">
                <p className="text-xs text-muted-foreground">
                  第 {version.versionNo} 版 · {formatShanghai(version.createdAt)} · {sourceLabel(version.sourceType)}
                </p>
                <p className="mt-2 whitespace-pre-wrap leading-6">{version.body || "没有正文"}</p>
              </li>
            ))}
            {content.versions.length === 0 ? (
              <li className="text-sm text-muted-foreground">还没有文案版本。</li>
            ) : null}
          </ol>
          <form action={addVersionAction} className="mt-4 grid gap-2 border-t border-border pt-4">
            <input type="hidden" name="contentId" value={content.id} />
            <Label htmlFor="version-body">追加新版本（旧版本保留）</Label>
            <Textarea id="version-body" name="body" rows={5} placeholder="把这一版文案完整贴进来" required />
            <div className="grid gap-1.5">
              <Label htmlFor="version-label">版本备注</Label>
              <Input id="version-label" name="versionLabel" placeholder="例如：按终审意见改开头" />
            </div>
            <Button type="submit" size="sm">保存新版本</Button>
          </form>
        </section>
        <div className="grid gap-4">
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-medium">目标账号与流程</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {content.targets.map((target) => (
                <li key={target.id} className="rounded-lg bg-background p-2">
                  <Link href={`/accounts/${target.accountId}`} className="hover:underline">
                    {target.account.group.name} · {PLATFORM_LABEL[target.account.platform as PlatformCode]} · {target.account.displayName}
                  </Link>
                  <p className="mt-1 text-xs text-muted-foreground">
                    状态 {target.status} · 评分门槛 {target.account.profile?.scoreThreshold ?? 85} 分
                  </p>
                </li>
              ))}
              {content.targets.length === 0 ? (
                <li className="text-sm text-muted-foreground">还没有指派账号。</li>
              ) : null}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">多账号时按最高门槛 {threshold} 分拦截。</p>
            {content.status === "inbox" ? (
              <form action={assignInboxAction} className="mt-3 grid gap-2 border-t border-border pt-3">
                <input type="hidden" name="contentId" value={content.id} />
                <Label htmlFor="detail-account">指派账号</Label>
                <NativeSelect id="detail-account" name="accountId" required defaultValue="">
                  <option value="" disabled>选择账号</option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.groupName} · {PLATFORM_LABEL[account.platform as PlatformCode]} · {account.displayName}
                    </option>
                  ))}
                </NativeSelect>
                <Button type="submit" size="sm">指派并转成草稿</Button>
              </form>
            ) : null}
            {content.status === "draft" || content.status === "rejected" ? (
              <form action={submitForReviewAction} className="mt-3 border-t border-border pt-3">
                <input type="hidden" name="contentId" value={content.id} />
                <Button type="submit" size="sm">提交人工终审</Button>
              </form>
            ) : null}
            {content.status === "pending_review" ? (
              <p className="mt-3 text-sm">
                已送审。<Link href="/reviews" className="text-primary hover:underline">去审核台终审</Link>
              </p>
            ) : null}
            {content.status === "ready" ? (
              <p className="mt-3 rounded-lg bg-[#e5f2ea] px-3 py-2 text-sm text-[#1f6b4a]">
                已发布就绪。请人工到平台发布，系统不会自动发布。
              </p>
            ) : null}
          </section>
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-medium">素材（{content.assetLinks.length}）</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {content.assetLinks.map((link) => (
                <li key={link.id} className="rounded-lg bg-background p-2">
                  <p className="break-all">{link.asset.fileName}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {ASSET_ROLE_LABEL[link.assetRole] ?? link.assetRole} · {link.version ? `第 ${link.version.versionNo} 版` : "整条内容"} ·{" "}
                    {link.asset.sourceType === "external_ref" ? "外部引用" : "本机素材"}
                  </p>
                </li>
              ))}
              {content.assetLinks.length === 0 ? (
                <li className="text-sm text-muted-foreground">还没有挂素材。</li>
              ) : null}
            </ul>
            <Link href="/assets" className="mt-3 inline-block text-xs text-primary hover:underline">去素材中心绑定</Link>
          </section>
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-medium">审核记录</h2>
            <ul className="mt-3 space-y-2 text-xs">
              {content.reviews.map((review) => (
                <li key={review.id} className="rounded-lg bg-background p-2">
                  <p>
                    {review.score ? `${String(review.score)} 分` : "未评分"} · {review.result} · {formatShanghai(review.createdAt)}
                  </p>
                  {review.comment ? <p className="mt-1 leading-5 text-muted-foreground">{review.comment}</p> : null}
                </li>
              ))}
              {content.reviews.length === 0 ? (
                <li className="text-sm text-muted-foreground">还没有审核记录。</li>
              ) : null}
            </ul>
          </section>
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-medium">发布记录</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {content.publications.map((publication) => (
                <li key={publication.id}>
                  <Link href={`/publications/${publication.id}`} className="hover:underline">
                    {PLATFORM_LABEL[publication.account.platform as PlatformCode]} · {publication.account.displayName} ·{" "}
                    {formatShanghai(publication.publishedAt)}
                  </Link>
                </li>
              ))}
              {content.publications.length === 0 ? (
                <li className="text-sm text-muted-foreground">还没有发布记录。</li>
              ) : null}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
