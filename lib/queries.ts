import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { rangeFromYmd } from "@/lib/dates";
import type { ListFilters } from "@/lib/filters";
import { isPlatformCode } from "@/lib/platforms";

export function publicationWhere(
  filters: ListFilters,
  accountIdOverride?: string,
): Prisma.PublicationWhereInput {
  const range = rangeFromYmd(filters.from, filters.to);
  const accountId = accountIdOverride ?? filters.accountId;
  const platform = filters.platform && isPlatformCode(filters.platform) ? filters.platform : undefined;
  return {
    deletedAt: null,
    publishedAt: { gte: range.gte, lt: range.lt },
    ...(accountId ? { accountId } : {}),
    ...(platform ? { account: { platform } } : {}),
    ...(filters.q
      ? {
          OR: [
            { title: { contains: filters.q, mode: "insensitive" } },
            { content: { title: { contains: filters.q, mode: "insensitive" } } },
            { account: { displayName: { contains: filters.q, mode: "insensitive" } } },
            { platformPostId: { contains: filters.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}

const publicationInclude = {
  content: { select: { id: true, title: true } },
  account: { include: { group: true } },
  metrics: { orderBy: { capturedAt: "desc" as const }, take: 1 },
} satisfies Prisma.PublicationInclude;

export async function listPublications(filters: ListFilters, accountIdOverride?: string) {
  const where = publicationWhere(filters, accountIdOverride);
  const pageSize = 20;
  const [total, rows] = await Promise.all([
    prisma.publication.count({ where }),
    prisma.publication.findMany({
      where,
      include: publicationInclude,
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
      skip: (filters.page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return { total, rows, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function getDashboard(filters: ListFilters) {
  const where = publicationWhere(filters);
  const [accountCount, publishCount, pendingReview, inboxCount, reviewQueue, readyCount, invalidRows, recent, grouped, accounts] =
    await Promise.all([
      prisma.platformAccount.count({ where: { deletedAt: null } }),
      prisma.publication.count({ where }),
      prisma.contentItem.count({
        where: { deletedAt: null, status: { in: ["draft", "pending_review"] } },
      }),
      prisma.contentItem.count({ where: { deletedAt: null, status: "inbox" } }),
      prisma.contentItem.count({ where: { deletedAt: null, status: "pending_review" } }),
      prisma.contentItem.count({ where: { deletedAt: null, status: "ready" } }),
      prisma.importRow.count({ where: { status: "invalid" } }),
      prisma.publication.findMany({
        where,
        include: publicationInclude,
        orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
        take: 8,
      }),
      prisma.publication.groupBy({
        by: ["accountId"],
        where,
        _count: { _all: true },
      }),
      prisma.platformAccount.findMany({
        where: {
          deletedAt: null,
          ...(filters.accountId ? { id: filters.accountId } : {}),
        },
        include: { group: true },
        orderBy: [{ group: { name: "asc" } }, { platform: "asc" }],
      }),
    ]);
  const counts = new Map(grouped.map((row) => [row.accountId, row._count._all]));
  return {
    accountCount,
    publishCount,
    pendingReview,
    inboxCount,
    reviewQueue,
    readyCount,
    invalidRows,
    recent,
    accounts: accounts.map((account) => ({
      ...account,
      publishCount: counts.get(account.id) ?? 0,
    })),
  };
}
