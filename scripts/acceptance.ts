import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { prisma } from "../lib/db";
import { rangeFromYmd, shanghaiYmd } from "../lib/dates";
import { runImport } from "../lib/import/service";
import { emptyAvailability, emptyMetricMap, readMetricMap } from "../lib/metrics";
import { appendMetricSnapshot } from "../lib/metrics-store";

function inRange(date: Date, from: string, to: string) {
  const range = rangeFromYmd(from, to);
  return date >= range.gte && date < range.lt;
}

async function main() {
  const user = await prisma.user.findFirst();
  assert.ok(user, "先运行种子，缺少登录用户");
  const accountCount = await prisma.platformAccount.count({ where: { deletedAt: null } });
  assert.ok(accountCount >= 10, `账号数 ${accountCount}，需要至少 10 个`);

  const byUid = async (uid: string) => {
    const account = await prisma.platformAccount.findFirst({ where: { platformUid: uid, deletedAt: null } });
    assert.ok(account, `缺少账号 ${uid}`);
    return account;
  };
  const dy = await byUid("HR-DY-001");
  const at = await byUid("AT-DY-001");
  const cn = await byUid("CN-DY-001");

  const sample = await prisma.publication.findFirst({
    where: { platformPostId: "DY-HR-1001", deletedAt: null },
    include: { metrics: { orderBy: { capturedAt: "desc" }, take: 1 } },
  });
  assert.ok(sample, "示例导入没有写入 DY-HR-1001");
  assert.equal(sample.accountId, dy.id);
  assert.equal(sample.sourceType, "import");
  assert.ok(sample.updatedAt);
  assert.equal(shanghaiYmd(sample.publishedAt), "2026-11-08");

  const nov8Dy = await prisma.publication.findMany({
    where: {
      accountId: dy.id,
      deletedAt: null,
      publishedAt: rangeFromYmd("2026-11-08", "2026-11-08"),
    },
  });
  const nov8At = await prisma.publication.findMany({
    where: {
      accountId: at.id,
      deletedAt: null,
      publishedAt: rangeFromYmd("2026-11-08", "2026-11-08"),
    },
  });
  assert.ok(nov8Dy.some((row) => row.platformPostId === "DY-HR-1001"));
  assert.equal(nov8Dy.some((row) => row.platformPostId === "DY-AT-2005"), false);
  assert.ok(nov8At.some((row) => row.platformPostId === "DY-AT-2005"));
  assert.equal(nov8At.some((row) => row.accountId !== at.id), false);

  const night = await prisma.publication.findFirst({ where: { platformPostId: "SPH-LC-4009" } });
  assert.ok(night);
  assert.equal(inRange(night.publishedAt, "2026-11-02", "2026-11-02"), true);
  assert.equal(inRange(night.publishedAt, "2026-11-01", "2026-11-01"), false);

  const early = await prisma.publication.findFirst({ where: { platformPostId: "DY-CN-3014" } });
  assert.ok(early);
  assert.equal(early.accountId, cn.id);
  assert.equal(inRange(early.publishedAt, "2026-11-08", "2026-11-08"), true);
  assert.equal(inRange(early.publishedAt, "2026-11-07", "2026-11-07"), false);

  const zero = await prisma.publication.findFirst({
    where: { platformPostId: "DY-CN-3007" },
    include: { metrics: true },
  });
  assert.ok(zero?.metrics[0]);
  const zeroMap = readMetricMap(zero.metrics[0].metrics);
  assert.equal(zeroMap.like_count, 0);
  assert.equal(zeroMap.comment_count, null);
  assert.notEqual(zeroMap.comment_count, 0);

  const sharedA = await prisma.publication.findFirst({ where: { platformPostId: "DY-HR-1011" } });
  const sharedB = await prisma.publication.findFirst({ where: { platformPostId: "SPH-HR-1012" } });
  assert.ok(sharedA && sharedB);
  assert.equal(sharedA.contentId, sharedB.contentId);
  assert.notEqual(sharedA.id, sharedB.id);
  assert.notEqual(sharedA.accountId, sharedB.accountId);

  const noMetric = await prisma.publication.findFirst({
    where: { platformPostId: "XHS-CN-3008" },
    include: { metrics: true },
  });
  assert.ok(noMetric);
  assert.equal(noMetric.metrics.length, 0);

  const before = await prisma.publication.count({ where: { deletedAt: null } });
  const sampleFile = await readFile("samples/history-import-sample.csv");
  const repeated = await runImport({
    buffer: sampleFile,
    filename: "history-import-sample.csv",
    userId: user.id,
  });
  const after = await prisma.publication.count({ where: { deletedAt: null } });
  assert.equal(after, before, "重复导入产生了新作品");
  assert.equal(repeated.summary.inserted, 0);
  assert.ok(repeated.summary.invalid >= 4, `失败行不足：${repeated.summary.invalid}`);

  const accounts = await prisma.platformAccount.findMany({
    where: { deletedAt: null },
    include: { group: true },
    orderBy: { platformUid: "asc" },
  });
  const run = Date.now().toString(36);
  const header =
    "内容键,账号组,平台,账号名称,平台账号ID,标题,文案,内容类型,发布时间,作品链接,平台作品ID,播放量,曝光,点赞,评论,分享,收藏,涨粉,平均观看时长秒,完播率,数据统计日期,数据来源";
  const platformLabel: Record<string, string> = {
    douyin: "抖音",
    wechat_channels: "视频号",
    xiaohongshu: "小红书",
  };
  const hundred = [header];
  for (let index = 0; index < 100; index += 1) {
    const account = accounts[index % accounts.length];
    const day = String((index % 27) + 1).padStart(2, "0");
    const postId = `ACC-${run}-${index}`;
    hundred.push(
      [
        "",
        account.group.name,
        platformLabel[account.platform],
        account.displayName,
        account.platformUid,
        `验收作品 ${index}`,
        `验收正文 ${index}`,
        "口播",
        `2025-06-${day} 10:00`,
        "",
        postId,
        String(1000 + index),
        "",
        "0",
        "",
        "",
        "",
        "",
        "",
        "",
        "2025-06-28",
        "验收",
      ].join(","),
    );
  }
  const first = await runImport({
    buffer: Buffer.from(hundred.join("\n")),
    filename: `acceptance-${run}.csv`,
    userId: user.id,
  });
  assert.equal(first.summary.inserted, 100, JSON.stringify(first.summary));
  assert.equal(first.summary.invalid, 0);
  const second = await runImport({
    buffer: Buffer.from(hundred.join("\n")),
    filename: `acceptance-${run}.csv`,
    userId: user.id,
  });
  assert.equal(second.summary.inserted, 0);
  assert.equal(second.summary.duplicate, 100);
  const imported = await prisma.publication.findMany({
    where: { platformPostId: { startsWith: `ACC-${run}-` } },
    include: { version: true, metrics: true, account: true },
  });
  assert.equal(imported.length, 100);
  for (const publication of imported) {
    const index = Number(publication.platformPostId?.split("-").pop());
    const account = accounts[index % accounts.length];
    assert.equal(publication.accountId, account.id);
    assert.equal(publication.title, `验收作品 ${index}`);
    assert.equal(publication.version.body, `验收正文 ${index}`);
    assert.equal(shanghaiYmd(publication.publishedAt), `2025-06-${String((index % 27) + 1).padStart(2, "0")}`);
    assert.equal(readMetricMap(publication.metrics[0]?.metrics).view_count, 1000 + index);
    assert.equal(readMetricMap(publication.metrics[0]?.metrics).like_count, 0);
    assert.equal(readMetricMap(publication.metrics[0]?.metrics).comment_count, null);
  }

  const mixedId = `MIX-${run}`;
  const account = accounts[0];
  const mixed = [
    header,
    ["", account.group.name, platformLabel[account.platform], account.displayName, account.platformUid, "混合成功甲", "正文甲", "口播", "2025-05-01 09:00", "", `${mixedId}-1`, "8", "", "0", "", "", "", "", "", "", "2025-05-02", "验收"].join(","),
    ["", account.group.name, platformLabel[account.platform], account.displayName, account.platformUid, "混合成功乙", "正文乙", "口播", "2025-05-02 09:00", "", `${mixedId}-2`, "9", "", "", "", "", "", "", "", "", "2025-05-03", "验收"].join(","),
    ["", account.group.name, platformLabel[account.platform], account.displayName, account.platformUid, "混合坏日期", "正文", "口播", "明天", "", `${mixedId}-bad-date`, "1", "", "", "", "", "", "", "", "", "2025-05-03", "验收"].join(","),
    ["", "", "抖音", "不存在的号", "NO-SUCH", "混合未知账号", "正文", "口播", "2025-05-01 09:00", "", `${mixedId}-bad-account`, "1", "", "", "", "", "", "", "", "", "2025-05-02", "验收"].join(","),
    ["", account.group.name, platformLabel[account.platform], account.displayName, account.platformUid, "混合坏数字", "正文", "口播", "2025-05-01 09:00", "", `${mixedId}-bad-number`, "很多", "", "", "", "", "", "", "", "", "2025-05-02", "验收"].join(","),
  ].join("\n");
  const mixedResult = await runImport({
    buffer: Buffer.from(mixed),
    filename: `mixed-${run}.csv`,
    userId: user.id,
  });
  assert.equal(mixedResult.summary.inserted, 2);
  assert.equal(mixedResult.summary.invalid, 3);
  assert.equal(await prisma.publication.count({ where: { platformPostId: { startsWith: `${mixedId}-bad` } } }), 0);

  const target = imported[0];
  const metrics = emptyMetricMap();
  metrics.view_count = 50;
  metrics.like_count = 0;
  const availability = emptyAvailability();
  availability.view_count = "provided";
  availability.like_count = "provided";
  const source = `验收补录-${run}`;
  const asOf = new Date("2025-06-28T15:59:59.000Z");
  const appended = await appendMetricSnapshot(prisma, {
    publicationId: target.id,
    metricAsOf: asOf,
    metricSource: source,
    metrics,
    rawValues: { view_count: "50", like_count: "0", comment_count: "" },
    availability,
    userId: user.id,
    sourceType: "manual",
  });
  assert.equal(appended, "inserted");
  const duplicate = await appendMetricSnapshot(prisma, {
    publicationId: target.id,
    metricAsOf: asOf,
    metricSource: source,
    metrics,
    rawValues: { view_count: "50", like_count: "0", comment_count: "" },
    availability,
    userId: user.id,
    sourceType: "manual",
  });
  assert.equal(duplicate, "duplicate");
  const changed = emptyMetricMap();
  changed.view_count = 51;
  changed.like_count = 0;
  const appendedAgain = await appendMetricSnapshot(prisma, {
    publicationId: target.id,
    metricAsOf: asOf,
    metricSource: source,
    metrics: changed,
    rawValues: { view_count: "51", like_count: "0" },
    availability,
    userId: user.id,
    sourceType: "manual",
  });
  assert.equal(appendedAgain, "inserted");
  const snapshots = await prisma.publicationMetric.findMany({
    where: { publicationId: target.id, metricSource: source },
    orderBy: { capturedAt: "asc" },
  });
  assert.equal(snapshots.length, 2);
  assert.equal(readMetricMap(snapshots[0].metrics).comment_count, null);
  assert.equal(readMetricMap(snapshots[0].metrics).like_count, 0);
  assert.equal(readMetricMap(snapshots[1].metrics).view_count, 51);
  await assert.rejects(() =>
    prisma.$executeRaw`UPDATE publication_metrics SET metrics = '{"view_count": 9}'::jsonb WHERE id = ${snapshots[0].id}::uuid`,
  );
  const still = await prisma.publicationMetric.findUnique({ where: { id: snapshots[0].id } });
  assert.equal(readMetricMap(still?.metrics).view_count, 50);

  console.log("阶段 1 验收通过");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
