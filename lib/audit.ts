import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";

export async function writeAudit(input: {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  changedFields?: Prisma.InputJsonValue;
}) {
  await prisma.auditLog.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      changedFields: input.changedFields,
    },
  });
}
