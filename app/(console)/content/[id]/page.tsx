import Link from "next/link";
import { notFound } from "next/navigation";
import { formatShanghai } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { PLATFORM_LABEL, type PlatformCode, sourceLabel } from "@/lib/platforms";
import { PageHeader } from "@/components/page-header";

export default async function ContentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const content = await prisma.contentItem.findFirst({
    where: { id, deletedAt: null },
    include: {
      versions: { orderBy: { versionNo: "asc" } },
      publications: {
        where: { deletedAt: null },
        include: { account: true },
        orderBy: { publishedAt: "asc" },
      },
    },
  });
  if (!content) notFound();

  return (
    <div>
      <PageHeader
        eyebrow="内容档案"
        title={content.title}
        description={`来源 ${sourceLabel(content.sourceType)} · 内容 ID ${content.id}`}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">版本</h2>
          <ol className="mt-3 space-y-3">
            {content.versions.map((version) => (
              <li key={version.id} className="rounded-lg bg-background p-3 text-sm">
                <p className="text-xs text-muted-foreground">第 {version.versionNo} 版 · {formatShanghai(version.createdAt)}</p>
                <p className="mt-2 whitespace-pre-wrap leading-6">{version.body || "没有正文"}</p>
              </li>
            ))}
          </ol>
        </section>
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">发布到了哪些账号</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {content.publications.map((publication) => (
              <li key={publication.id}>
                <Link href={`/publications/${publication.id}`} className="hover:underline">
                  {PLATFORM_LABEL[publication.account.platform as PlatformCode]} · {publication.account.displayName} ·{" "}
                  {formatShanghai(publication.publishedAt)}
                </Link>
              </li>
            ))}
          </ul>
          {content.publications.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">还没有发布记录。</p>
          ) : null}
        </section>
      </div>
    </div>
  );
}
