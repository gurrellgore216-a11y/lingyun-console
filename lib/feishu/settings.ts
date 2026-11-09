import { prisma } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/secret-box";
import {
  FeishuError,
  getTenantToken,
  listBaseTables,
  listVisibleBases,
  readBitable,
  testFeishuCredentials,
  type FeishuBase,
  type FeishuSheet,
  type FeishuTable,
} from "@/lib/feishu/client";

const PROVIDER = "feishu";

export type FeishuStatus = {
  configured: boolean;
  connected: boolean;
  appId: string | null;
  status: "unconfigured" | "connected" | "error";
  lastError: string | null;
  lastCheckedAt: string | null;
};

async function readStored(): Promise<{ appId: string; appSecret: string } | null> {
  const row = await prisma.integrationSetting.findUnique({ where: { provider: PROVIDER } });
  if (row) {
    return { appId: row.appId, appSecret: decryptSecret(row.secretCipher) };
  }
  const appId = process.env.FEISHU_APP_ID?.trim();
  const appSecret = process.env.FEISHU_APP_SECRET?.trim();
  if (appId && appSecret) return { appId, appSecret };
  return null;
}

export async function getFeishuStatus(): Promise<FeishuStatus> {
  const row = await prisma.integrationSetting.findUnique({ where: { provider: PROVIDER } });
  if (!row) {
    const fromEnv = Boolean(process.env.FEISHU_APP_ID?.trim() && process.env.FEISHU_APP_SECRET?.trim());
    return {
      configured: fromEnv,
      connected: false,
      appId: process.env.FEISHU_APP_ID?.trim() || null,
      status: "unconfigured",
      lastError: fromEnv ? "环境变量里有凭证，但还没有测试连接。" : null,
      lastCheckedAt: null,
    };
  }
  return {
    configured: true,
    connected: row.status === "connected",
    appId: row.appId,
    status: row.status === "connected" ? "connected" : row.status === "error" ? "error" : "unconfigured",
    lastError: row.lastError,
    lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
  };
}

export async function saveAndTestFeishu(input: {
  appId: string;
  appSecret: string | null;
  userId: string;
}): Promise<FeishuStatus> {
  const appId = input.appId.trim();
  if (!appId) throw new FeishuError("请填写 App ID");
  const existing = await prisma.integrationSetting.findUnique({ where: { provider: PROVIDER } });
  const secret = input.appSecret?.trim() || (existing ? decryptSecret(existing.secretCipher) : process.env.FEISHU_APP_SECRET?.trim() || "");
  if (!secret) throw new FeishuError("请填写 App Secret");
  try {
    await testFeishuCredentials(appId, secret);
    await prisma.integrationSetting.upsert({
      where: { provider: PROVIDER },
      create: {
        provider: PROVIDER,
        appId,
        secretCipher: encryptSecret(secret),
        status: "connected",
        lastError: null,
        lastCheckedAt: new Date(),
        createdBy: input.userId,
        sourceType: "manual",
      },
      update: {
        appId,
        secretCipher: encryptSecret(secret),
        status: "connected",
        lastError: null,
        lastCheckedAt: new Date(),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "连接失败";
    if (existing || secret) {
      await prisma.integrationSetting.upsert({
        where: { provider: PROVIDER },
        create: {
          provider: PROVIDER,
          appId,
          secretCipher: encryptSecret(secret),
          status: "error",
          lastError: message,
          lastCheckedAt: new Date(),
          createdBy: input.userId,
          sourceType: "manual",
        },
        update: {
          appId,
          secretCipher: encryptSecret(secret),
          status: "error",
          lastError: message,
          lastCheckedAt: new Date(),
        },
      });
    }
    throw new FeishuError(message);
  }
  return getFeishuStatus();
}

async function requireCredentials() {
  const stored = await readStored();
  if (!stored) throw new FeishuError("还没有飞书凭证。请先填写 App ID 和 App Secret 并测试连接。");
  const token = await getTenantToken(stored.appId, stored.appSecret);
  return { ...stored, token };
}

export async function loadVisibleBases(): Promise<FeishuBase[]> {
  const { token } = await requireCredentials();
  return listVisibleBases(token);
}

export async function loadBaseTables(appToken: string): Promise<FeishuTable[]> {
  const { token } = await requireCredentials();
  return listBaseTables(token, appToken);
}

export async function loadBitable(appToken: string, tableId: string): Promise<FeishuSheet> {
  const { token } = await requireCredentials();
  return readBitable(token, appToken, tableId);
}
