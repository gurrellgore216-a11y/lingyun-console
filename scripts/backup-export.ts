/**
 * 只读备份导出：把账号分组、账号、作品与最新一条指标快照导出为 JSON。
 * 不写业务表、不删除任何记录；不导出 IntegrationSetting 等凭证密文。
 * 用法：npm run backup:data
 * 产物：data/backups/console-backup-YYYYMMDD-HHmmss.json（已被 .gitignore 排除）
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

async function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!existsSync(envPath)) return;
  const text = await readFile(envPath, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !process.env[key]) process.env[key] = value;
  }
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

async function main() {
  await loadDotEnv();
  const { prisma } = await import("../lib/db");

  const groups = await prisma.accountGroup.findMany({
    where: { deletedAt: null },
    include: {
      accounts: {
        where: { deletedAt: null },
        include: { profile: true },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const publications = await prisma.publication.findMany({
    where: { deletedAt: null },
    include: {
      account: {
        select: {
          displayName: true,
          platform: true,
          platformUid: true,
          group: { select: { name: true } },
        },
      },
      metrics: { orderBy: { capturedAt: "desc" }, take: 1 },
    },
    orderBy: { publishedAt: "asc" },
  });

  const now = new Date();
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

  const summary = {
    exportedAt: now.toISOString(),
    accountGroups: groups.length,
    accounts: groups.reduce((sum, group) => sum + group.accounts.length, 0),
    publications: publications.length,
    latestMetricSnapshots: publications.filter((item) => item.metrics.length > 0).length,
  };

  const payload = {
    summary,
    groups,
    publications: publications.map((item) => ({
      id: item.id,
      title: item.title,
      platformPostId: item.platformPostId,
      postUrl: item.postUrl,
      publishedAt: item.publishedAt.toISOString(),
      status: item.status,
      account: item.account,
      latestMetric: item.metrics[0]
        ? {
            metricAsOf: item.metrics[0].metricAsOf.toISOString(),
            capturedAt: item.metrics[0].capturedAt.toISOString(),
            metrics: item.metrics[0].metrics,
          }
        : null,
    })),
  };

  const dir = path.resolve(process.cwd(), "data", "backups");
  await mkdir(dir, { recursive: true });
  const outPath = path.join(dir, `console-backup-${stamp}.json`);
  await writeFile(outPath, JSON.stringify(payload, null, 2), "utf8");

  console.log("只读备份完成");
  console.log(`分组 ${summary.accountGroups} · 账号 ${summary.accounts} · 作品 ${summary.publications} · 带最新指标 ${summary.latestMetricSnapshots}`);
  console.log(outPath);

  await prisma.$disconnect();
}

main().catch((error) => {
  console.error("备份失败：", error);
  process.exitCode = 1;
});
