import { prisma } from "@/lib/db";
import type { AccountRef } from "@/lib/import/validate";
import type { PlatformCode } from "@/lib/platforms";

export async function listAccountRefs(): Promise<AccountRef[]> {
  const rows = await prisma.platformAccount.findMany({
    where: { deletedAt: null, group: { deletedAt: null } },
    include: { group: true },
    orderBy: [{ group: { name: "asc" } }, { platform: "asc" }, { displayName: "asc" }],
  });
  return rows.map((row) => ({
    id: row.id,
    platform: row.platform as PlatformCode,
    platformUid: row.platformUid,
    displayName: row.displayName,
    groupName: row.group.name,
    groupId: row.groupId,
  }));
}

export type AccountOption = AccountRef & { status: string };

export async function listAccountOptions(): Promise<AccountOption[]> {
  const rows = await prisma.platformAccount.findMany({
    where: { deletedAt: null, group: { deletedAt: null } },
    include: { group: true },
    orderBy: [{ group: { name: "asc" } }, { platform: "asc" }, { displayName: "asc" }],
  });
  return rows.map((row) => ({
    id: row.id,
    platform: row.platform as PlatformCode,
    platformUid: row.platformUid,
    displayName: row.displayName,
    groupName: row.group.name,
    groupId: row.groupId,
    status: row.status,
  }));
}
