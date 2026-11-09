import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma, isUniqueViolation } from "@/lib/db";
import { parseIntakePayload, intakeStatus, type IntakeInput } from "./status";

export class IntakeError extends Error {}

export type IntakeResult = {
  contentId: string;
  versionNo: number;
  status: string;
  accountId: string | null;
  jobId: string;
  duplicated: boolean;
};

/** 外部工具的素材只是引用，不下载、不搬运文件。 */
async function linkExternalRef(
  tx: Prisma.TransactionClient,
  input: {
    ref: string;
    contentId: string;
    versionId: string;
    actorId: string | null;
  },
) {
  const sha256 = createHash("sha256").update(input.ref).digest("hex");
  let asset = await tx.asset.findFirst({ where: { sha256, sourceType: "external_ref" } });
  if (!asset) {
    const parts = input.ref.split(/[\\/]/).filter(Boolean);
    asset = await tx.asset.create({
      data: {
        storageKey: input.ref.slice(0, 500),
        fileName: (parts.at(-1) || input.ref).slice(0, 300),
        mimeType: null,
        sha256,
        sourceType: "external_ref",
        createdBy: input.actorId,
      },
    });
  }
  const existing = await tx.contentAssetLink.findFirst({
    where: { contentId: input.contentId, versionId: input.versionId, assetId: asset.id },
  });
  if (!existing) {
    await tx.contentAssetLink.create({
      data: {
        contentId: input.contentId,
        versionId: input.versionId,
        assetId: asset.id,
        assetRole: "reference",
        createdBy: input.actorId,
        sourceType: "intake",
      },
    });
  }
}

function versionMetadata(payload: IntakeInput): Prisma.InputJsonValue {
  return {
    ...payload.metadata,
    ...(payload.version_label ? { versionLabel: payload.version_label } : {}),
    ...(payload.created_at ? { submittedAt: payload.created_at } : {}),
    assetRefs: payload.asset_refs,
  } as Prisma.InputJsonValue;
}

/**
 * 阶段 2 收件箱唯一写入口。外部工具只能调用接口，不能直接写业务表。
 * 幂等键 = source_system + external_task_id；重复提交返回第一次的结果。
 */
export async function intakeContent(raw: unknown, actorId: string | null = null): Promise<IntakeResult> {
  const parsed = parseIntakePayload(raw);
  if (!parsed.ok) throw new IntakeError(parsed.errors.join("；"));
  const payload = parsed.value;
  const jobId = `${payload.source_system}:${payload.external_task_id}`;

  const replay = async (): Promise<IntakeResult | null> => {
    const job = await prisma.externalJob.findUnique({ where: { jobId } });
    if (!job?.contentId || job.status !== "succeeded") return null;
    const content = await prisma.contentItem.findUnique({ where: { id: job.contentId } });
    if (!content) return null;
    const last = await prisma.contentVersion.findFirst({
      where: { contentId: content.id },
      orderBy: { versionNo: "desc" },
    });
    return {
      contentId: content.id,
      versionNo: last?.versionNo ?? 0,
      status: content.status,
      accountId: await firstTargetAccount(content.id),
      jobId,
      duplicated: true,
    };
  };

  const existing = await replay();
  if (existing) return existing;

  try {
    return await prisma.$transaction(async (tx) => {
      let accountId: string | null = null;
      if (payload.account_id) {
        const account = await tx.platformAccount.findFirst({
          where: { id: payload.account_id, deletedAt: null },
        });
        if (!account) throw new IntakeError("account_id 找不到有效账号");
        accountId = account.id;
      }
      if (payload.topic_id) {
        const topic = await tx.topicIdea.findUnique({ where: { id: payload.topic_id } });
        if (!topic) throw new IntakeError("topic_id 找不到选题");
      }
      if (payload.content_id) {
        const content = await tx.contentItem.findFirst({
          where: { id: payload.content_id, deletedAt: null },
        });
        if (!content) throw new IntakeError("content_id 找不到对应内容");
      }

      const externalKey = `${payload.source_system}:${payload.external_task_id}`;
      const content =
        (payload.content_id
          ? await tx.contentItem.findFirst({ where: { id: payload.content_id, deletedAt: null } })
          : null) ??
        (await tx.contentItem.findUnique({ where: { externalKey } }).catch(() => null)) ??
        (await tx.contentItem.create({
          data: {
            title: payload.title ?? "未命名内容",
            topicId: payload.topic_id ?? null,
            externalKey,
            sourceType: payload.source_system,
            status: intakeStatus(accountId ?? undefined),
            createdBy: actorId,
          },
        }));

      const lastVersion = await tx.contentVersion.findFirst({
        where: { contentId: content.id },
        orderBy: { versionNo: "desc" },
      });
      const versionNo = (lastVersion?.versionNo ?? 0) + 1;
      const version = await tx.contentVersion.create({
        data: {
          contentId: content.id,
          versionNo,
          body: payload.script_text ?? "",
          metadata: versionMetadata(payload),
          status: "draft",
          createdBy: actorId,
          sourceType: payload.source_system,
        },
      });

      if (accountId) {
        const target = await tx.contentTarget.findFirst({
          where: { contentId: content.id, accountId },
        });
        if (!target) {
          await tx.contentTarget.create({
            data: {
              contentId: content.id,
              accountId,
              status: "planned",
              createdBy: actorId,
              sourceType: payload.source_system,
            },
          });
        }
      }

      for (const ref of payload.asset_refs) {
        await linkExternalRef(tx, {
          ref,
          contentId: content.id,
          versionId: version.id,
          actorId,
        });
      }

      await tx.externalJob.create({
        data: {
          jobId,
          provider: payload.source_system,
          contentId: content.id,
          requestRef: payload.external_task_id.slice(0, 200),
          status: "succeeded",
          resultRef: content.id,
          createdBy: actorId,
          sourceType: "intake",
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: "content_intake",
          entityType: "content_item",
          entityId: content.id,
          changedFields: {
            jobId,
            sourceSystem: payload.source_system,
            accountId,
            versionNo,
            status: content.status,
            assetRefs: payload.asset_refs.length,
          } as Prisma.InputJsonValue,
        },
      });

      return {
        contentId: content.id,
        versionNo,
        status: content.status,
        accountId,
        jobId,
        duplicated: false,
      };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const raced = await replay();
      if (raced) return raced;
    }
    if (error instanceof IntakeError) throw error;
    throw error;
  }
}

async function firstTargetAccount(contentId: string): Promise<string | null> {
  const target = await prisma.contentTarget.findFirst({ where: { contentId } });
  return target?.accountId ?? null;
}
