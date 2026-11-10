/**
 * 只读盘点：账号 / 作品指标覆盖 / 导入批次 / 标题重复组。
 * 不写业务表、不删除任何记录；用于“备份后清空重建”前的清单核对。
 * 产物：data/backups/inventory-YYYYMMDD-HHmmss.json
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

const SEED_UID = /^(HR|AT|CN|LC)-(DY|SPH|XHS)-001$/;

async function main() {
  await loadDotEnv();
  const { prisma } = await import("../lib/db");

  const accounts = await prisma.platformAccount.findMany({
    where: {},
    include: {
      group: { select: { name: true, category: true, deletedAt: true } },
      _count: { select: { publications: true } },
    },
    orderBy: [{ group: { name: "asc" } }, { platform: "asc" }],
  });

  const publications = await prisma.publication.findMany({
    where: {},
    select: {
      id: true,
      title: true,
      accountId: true,
      sourceType: true,
      status: true,
      deletedAt: true,
      publishedAt: true,
      postUrl: true,
      platformPostId: true,
      metrics: { select: { id: true }, take: 1, orderBy: { capturedAt: "desc" } },
    },
  });

  const batches = await prisma.importBatch.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      sourceFile: true,
      status: true,
      accountId: true,
      totalRows: true,
      committedRows: true,
      duplicateRows: true,
      failedRows: true,
      createdAt: true,
    },
  });

  const metricByAccount = new Map<string, number>();
  const pubByAccount = new Map<string, number>();
  for (const pub of publications) {
    pubByAccount.set(pub.accountId, (pubByAccount.get(pub.accountId) ?? 0) + 1);
    if (pub.metrics.length > 0) metricByAccount.set(pub.accountId, (metricByAccount.get(pub.accountId) ?? 0) + 1);
  }

  const grouped = new Map<string, string[]>();
  for (const pub of publications) {
    if (!pub.title) continue;
    const key = `${pub.accountId}||${pub.title}`;
    grouped.set(key, [...(grouped.get(key) ?? []), pub.id]);
  }
  const duplicateTitles = [...grouped.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([key, ids]) => {
      const [accountId, title] = key.split("||");
      return { accountId, title, count: ids.length };
    });

  const rows = accounts.map((account) => ({
    id: account.id,
    group: account.group.name,
    platform: account.platform,
    platformUid: account.platformUid,
    displayName: account.displayName,
    status: account.status,
    sourceType: account.sourceType,
    deletedAt: account.deletedAt,
    seedDemo: account.sourceType === "system" || Boolean(account.platformUid && SEED_UID.test(account.platformUid)),
    publications: pubByAccount.get(account.id) ?? 0,
    publicationsWithMetric: metricByAccount.get(account.id) ?? 0,
  }));

  const summary = {
    accounts: rows.length,
    activeAccounts: rows.filter((row) => !row.deletedAt).length,
    seedDemoAccounts: rows.filter((row) => row.seedDemo).length,
    manualAccounts: rows.filter((row) => !row.seedDemo).length,
    publications: publications.length,
    publicationsWithMetric: publications.filter((pub) => pub.metrics.length > 0).length,
    batches: batches.length,
    committedBatches: batches.filter((b) => b.status === "committed").length,
    partialBatches: batches.filter((b) => b.status === "partial").length,
    uploadedOrValidatedBatches: batches.filter((b) => b.status === "uploaded" || b.status === "validated").length,
    duplicateTitleGroups: duplicateTitles.length,
  };

  console.log("=== 概览 ===");
  console.log(JSON.stringify(summary, null, 2));
  console.log("\n=== 账号清单（seedDemo=true 为内置演示种子，候选清理；false 为手工/真实）===");
  for (const row of rows) {
    console.log(
      `${row.seedDemo ? "[种子]" : "[手工]"} ${row.group} · ${row.displayName} (${row.platform}/${row.platformUid ?? "无UID"}) ` +
        `状态=${row.status} 删除=${row.deletedAt ? "是" : "否"} 作品=${row.publications} 带指标=${row.publicationsWithMetric} source=${row.sourceType}`,
    );
  }
  console.log("\n=== 导入批次 ===");
  for (const batch of batches) {
    console.log(
      `${batch.status} ${batch.sourceFile} 总=${batch.totalRows} 新建=${batch.committedRows} 重复=${batch.duplicateRows} 失败=${batch.failedRows}`,
    );
  }
  console.log(`\n同账号同标题重复组：${duplicateTitles.length}`);

  const now = new Date();
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const dir = path.resolve(process.cwd(), "data", "backups");
  await mkdir(dir, { recursive: true });
  const outPath = path.join(dir, `inventory-${stamp}.json`);
  await writeFile(
    outPath,
    JSON.stringify({ generatedAt: now.toISOString(), summary, accounts: rows, batches, duplicateTitles }, null, 2),
    "utf8",
  );
  console.log("盘点清单：", outPath);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error("盘点失败：", error);
  process.exitCode = 1;
});
