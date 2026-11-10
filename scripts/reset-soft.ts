/**
 * 备份后可逆清空重建（软删除，不物理删除）。
 * 默认 dry-run：只统计将被软隐藏的范围，不写库。
 * --apply：先导出 pre-reset JSON 备份，再把账号/分组/作品/内容置为 deletedAt，
 *          并清掉导入批次（级联删除批次行）；不删登录用户、集成凭证、指标快照行。
 * 恢复：把对应记录 deletedAt 置回 null 即可；备份在 data/backups/pre-reset-*.json。
 * 注意：.env 的 SEED_ON_BOOT=true 会在 dev 重启时重新播种内置演示账号，重建前请先改为 false。
 *
 * 用法：
 *   npm run reset:soft          # 只看影响面
 *   npm run reset:soft:apply     # 先备份再软删
 */
import { existsSync, readFileSync } from "node:fs";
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
  const apply = process.argv.includes("--apply");
  const { prisma } = await import("../lib/db");

  const scope = {
    accounts: await prisma.platformAccount.count({ where: { deletedAt: null } }),
    groups: await prisma.accountGroup.count({ where: { deletedAt: null } }),
    publications: await prisma.publication.count({ where: { deletedAt: null } }),
    contentItems: await prisma.contentItem.count({ where: { deletedAt: null } }),
    batches: await prisma.importBatch.count(),
  };

  console.log(apply ? "=== APPLY：将执行备份 + 软删 ===" : "=== DRY-RUN：影响面（未写库）===");
  console.table(scope);

  const envText = readFileSync(path.resolve(process.cwd(), ".env"), "utf8");
  const seedOn = envText
    .split(/\r?\n/)
    .some((line) => /^SEED_ON_BOOT\s*=\s*true/i.test(line.trim()));
  if (seedOn) {
    console.warn("注意：.env 中 SEED_ON_BOOT=true，dev 重启会重新播种内置演示账号；重建前建议改为 false。");
  }

  if (!apply) {
    console.log("确认影响面后执行：npm run reset:soft:apply。软删除可逆，不物理删除、不删登录账号与凭证。");
    await prisma.$disconnect();
    return;
  }

  const now = new Date();
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

  // 1) apply 前先落一份只读 JSON 备份（账号 + 作品最新指标）
  const accounts = await prisma.platformAccount.findMany({
    where: { deletedAt: null },
    include: { group: { select: { name: true } } },
  });
  const publications = await prisma.publication.findMany({
    where: { deletedAt: null },
    include: { metrics: { orderBy: { capturedAt: "desc" }, take: 1 } },
  });
  const dir = path.resolve(process.cwd(), "data", "backups");
  await mkdir(dir, { recursive: true });
  const backupPath = path.join(dir, `pre-reset-${stamp}.json`);
  await writeFile(
    backupPath,
    JSON.stringify({ exportedAt: now.toISOString(), scope, accounts, publications }, null, 2),
    "utf8",
  );
  console.log("前置备份：", backupPath);

  // 2) 软删：只置 deletedAt，不删行、不删指标快照
  await prisma.publication.updateMany({ where: { deletedAt: null }, data: { deletedAt: now } });
  await prisma.contentItem.updateMany({ where: { deletedAt: null }, data: { deletedAt: now } });
  await prisma.platformAccount.updateMany({ where: { deletedAt: null }, data: { deletedAt: now } });
  await prisma.accountGroup.updateMany({ where: { deletedAt: null }, data: { deletedAt: now } });
  const removedBatches = await prisma.importBatch.deleteMany({});

  const after = {
    accounts: await prisma.platformAccount.count({ where: { deletedAt: null } }),
    groups: await prisma.accountGroup.count({ where: { deletedAt: null } }),
    publications: await prisma.publication.count({ where: { deletedAt: null } }),
    batchesRemoved: removedBatches.count,
  };
  console.log("=== 软删完成，当前可见数据 ===");
  console.table(after);
  console.log("重建：到账号中心逐个新建，或用「批量建档」粘贴表格行；历史数据可从备份 JSON 核对或按 deletedAt 恢复。");

  await prisma.$disconnect();
}

main().catch((error) => {
  console.error("软重置失败：", error);
  process.exitCode = 1;
});
