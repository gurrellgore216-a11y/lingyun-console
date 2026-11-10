"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAudit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { isUniqueViolation, prisma } from "@/lib/db";
import { isPlatformCode, parsePlatform } from "@/lib/platforms";

export type ActionState = { ok: boolean; message: string } | null;

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export async function createGroupAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const name = text(formData, "name");
  if (!name) return { ok: false, message: "请填写账号组名称" };
  const existing = await prisma.accountGroup.findFirst({
    where: { name, deletedAt: null },
  });
  if (existing) return { ok: false, message: "已有同名账号组" };
  const group = await prisma.accountGroup.create({
    data: {
      name,
      category: text(formData, "category") || "内容品牌",
      description: text(formData, "description") || null,
      createdBy: user.id,
      sourceType: "manual",
    },
  });
  await writeAudit({
    actorId: user.id,
    action: "create_group",
    entityType: "account_group",
    entityId: group.id,
    changedFields: { name },
  });
  revalidatePath("/accounts");
  redirect("/accounts");
}

export async function createAccountAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const displayName = text(formData, "displayName");
  const platform = text(formData, "platform");
  const groupId = text(formData, "groupId");
  const platformUid = text(formData, "platformUid") || null;
  if (!displayName) return { ok: false, message: "请填写账号名称" };
  if (!isPlatformCode(platform)) return { ok: false, message: "请选择平台" };
  if (!groupId) return { ok: false, message: "请选择账号组" };
  const threshold = Number(text(formData, "scoreThreshold") || "85");
  try {
    const account = await prisma.platformAccount.create({
      data: {
        groupId,
        platform,
        platformUid,
        displayName,
        profileUrl: text(formData, "profileUrl") || null,
        createdBy: user.id,
        sourceType: "manual",
        profile: {
          create: {
            positioning: text(formData, "positioning") || null,
            audience: { description: text(formData, "audience") },
            contentRules: { pillars: text(formData, "pillars") },
            writingRules: {
              tone: text(formData, "tone"),
              wordCount: text(formData, "wordCount"),
            },
            scoreThreshold: Number.isFinite(threshold) ? threshold : 85,
            createdBy: user.id,
            sourceType: "manual",
          },
        },
      },
    });
    await writeAudit({
      actorId: user.id,
      action: "create_account",
      entityType: "platform_account",
      entityId: account.id,
      changedFields: { displayName, platform, platformUid },
    });
    revalidatePath("/accounts");
    redirect(`/accounts/${account.id}`);
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, message: "这个平台账号 ID 已经存在" };
    }
    throw error;
  }
}

export async function updateAccountAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = text(formData, "id");
  const displayName = text(formData, "displayName");
  const status = text(formData, "status");
  if (!displayName) return { ok: false, message: "请填写账号名称" };
  if (!["active", "paused", "archived"].includes(status)) {
    return { ok: false, message: "状态不正确" };
  }
  const threshold = Number(text(formData, "scoreThreshold") || "85");
  const platformUid = text(formData, "platformUid") || null;
  try {
    await prisma.platformAccount.update({
      where: { id },
      data: {
        displayName,
        status,
        platformUid,
        profileUrl: text(formData, "profileUrl") || null,
        profile: {
          upsert: {
            create: {
              positioning: text(formData, "positioning") || null,
              audience: { description: text(formData, "audience") },
              contentRules: { pillars: text(formData, "pillars") },
              writingRules: { tone: text(formData, "tone"), wordCount: text(formData, "wordCount") },
              scoreThreshold: Number.isFinite(threshold) ? threshold : 85,
              createdBy: user.id,
              sourceType: "manual",
            },
            update: {
              positioning: text(formData, "positioning") || null,
              audience: { description: text(formData, "audience") },
              contentRules: { pillars: text(formData, "pillars") },
              writingRules: { tone: text(formData, "tone"), wordCount: text(formData, "wordCount") },
              scoreThreshold: Number.isFinite(threshold) ? threshold : 85,
            },
          },
        },
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, message: "这个平台账号 ID 已经存在" };
    throw error;
  }
  await writeAudit({
    actorId: user.id,
    action: "update_account",
    entityType: "platform_account",
    entityId: id,
    changedFields: { displayName, status, platformUid },
  });
  revalidatePath(`/accounts/${id}`);
  revalidatePath("/accounts");
  return { ok: true, message: "账号资料已保存。历史发布仍挂在原来的账号 ID 上。" };
}

/**
 * 批量建档：每行「账号组,平台,展示名称,平台ID,主页链接」（后两列可空）。
 * 组不存在则自动新建；同一平台+平台ID 已存在则跳过，不覆盖、不改名。
 */
export async function bulkImportAccountsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const raw = String(formData.get("rows") ?? "");
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return { ok: false, message: "请粘贴至少一行账号" };

  let created = 0;
  let skipped = 0;
  const problems: string[] = [];
  const groupCache = new Map<string, string>();

  for (let index = 0; index < lines.length; index += 1) {
    const cells = lines[index].split(/[,，\t;；]/).map((cell) => cell.trim());
    const [groupName, platformText, displayName, platformUid, profileUrl] = cells;
    if (!groupName || !platformText || !displayName) {
      problems.push(`第${index + 1}行：缺少组名 / 平台 / 名称`);
      continue;
    }
    const platform = parsePlatform(platformText);
    if (!platform) {
      problems.push(`第${index + 1}行：平台「${platformText}」认不出（抖音 / 视频号 / 小红书）`);
      continue;
    }

    let groupId = groupCache.get(groupName);
    if (!groupId) {
      const existingGroup = await prisma.accountGroup.findFirst({ where: { name: groupName, deletedAt: null } });
      if (existingGroup) {
        groupId = existingGroup.id;
      } else {
        const group = await prisma.accountGroup.create({
          data: { name: groupName, category: "内容品牌", createdBy: user.id, sourceType: "manual" },
        });
        groupId = group.id;
      }
      groupCache.set(groupName, groupId);
    }

    const uid = platformUid || null;
    if (uid) {
      const duplicated = await prisma.platformAccount.findFirst({ where: { platform, platformUid: uid } });
      if (duplicated) {
        skipped += 1;
        continue;
      }
    }
    try {
      await prisma.platformAccount.create({
        data: {
          groupId,
          platform,
          platformUid: uid,
          displayName,
          profileUrl: profileUrl || null,
          createdBy: user.id,
          sourceType: "manual",
          profile: { create: { scoreThreshold: 85, createdBy: user.id, sourceType: "manual" } },
        },
      });
      created += 1;
    } catch (error) {
      if (isUniqueViolation(error)) {
        skipped += 1;
      } else {
        problems.push(`第${index + 1}行：${error instanceof Error ? error.message : "写入失败"}`);
      }
    }
  }

  await writeAudit({
    actorId: user.id,
    action: "bulk_import_accounts",
    entityType: "account_group",
    changedFields: { created, skipped, problems: problems.length },
  });
  revalidatePath("/accounts");

  const summary = `新建 ${created} 个，跳过已存在 ${skipped} 个`;
  if (problems.length > 0) {
    return { ok: false, message: `${summary}；问题行：${problems.slice(0, 8).join("；")}${problems.length > 8 ? "……" : ""}` };
  }
  return { ok: true, message: `${summary}。点进账号可补定位、受众与质量门槛。` };
}
