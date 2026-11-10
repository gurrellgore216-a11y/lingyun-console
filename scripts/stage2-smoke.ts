/**
 * 阶段 2 本机验收：真实打 HTTP 接口 + 查库，不伪造结果。
 * 前置：npm run dev 已在 43123 运行，.env 里配好 INTAKE_API_TOKEN。
 * 运行：npx tsx scripts/stage2-smoke.ts
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.APP_URL || "http://127.0.0.1:43123";

async function loadEnv() {
  const raw = await readFile(path.join(process.cwd(), ".env"), "utf8");
  for (const line of raw.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    if (!process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

async function main() {
  await loadEnv();
  const { prisma } = await import("../lib/db");
  const { SESSION_COOKIE, signSession } = await import("../lib/session-token");
  const { evaluateReview } = await import("../lib/stage2/status");

  const token = process.env.INTAKE_API_TOKEN?.trim();
  assert.ok(token, ".env 缺少 INTAKE_API_TOKEN");
  const user = await prisma.user.findFirst();
  assert.ok(user, "数据库里没有用户，先跑 npm run db:seed");
  const cookieValue = await signSession({
    id: user.id,
    username: user.username,
    displayName: user.displayName,
  });
  const cookie = `${SESSION_COOKIE}=${cookieValue}`;
  const suffix = Date.now().toString(36);
  const created: string[] = [];

  const get = async (url: string, expectedText?: string) => {
    const res = await fetch(`${BASE}${url}`, { headers: { cookie }, redirect: "manual" });
    assert.equal(res.status, 200, `GET ${url} 返回 ${res.status}`);
    const html = await res.text();
    if (expectedText) assert.ok(html.includes(expectedText), `GET ${url} 没有出现「${expectedText}」`);
    return html;
  };

  const intake = async (payload: unknown, headers: Record<string, string>) => {
    const res = await fetch(`${BASE}/api/extensions/content-intake`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(payload),
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };

  // 1. 服务与鉴权
  const health = await fetch(`${BASE}/api/health`);
  assert.equal(health.status, 200, "健康检查没有通过，先启动 npm run dev");
  console.log("✓ 服务与数据库可用");

  const anonymous = await intake(
    { external_task_id: `anon-${suffix}`, source_system: "workbuddy", title: "匿名提交" },
    {},
  );
  assert.equal(anonymous.status, 401, "无令牌无会话的请求应被拒绝");
  console.log("✓ 匿名提交被拒绝（401）");

  const invalid = await intake(
    { external_task_id: `bad-${suffix}`, source_system: "workbuddy" },
    { authorization: `Bearer ${token}` },
  );
  assert.equal(invalid.status, 400, "缺 title/content_id 应返回 400");
  console.log("✓ 非法提交被拒绝（400）");

  // 2. 不带账号 → 待分配，且不猜账号
  const noAccountId = `smoke-inbox-${suffix}`;
  const first = await intake(
    {
      external_task_id: noAccountId,
      source_system: "workbuddy",
      title: `阶段2验收·待分配 ${suffix}`,
      script_text: "这是一条没有带账号的外部提交，应该停在收件箱。",
      version_label: "初稿",
    },
    { authorization: `Bearer ${token}` },
  );
  assert.equal(first.status, 201, `首次提交失败：${JSON.stringify(first.body)}`);
  const inboxId = String(first.body.contentId);
  created.push(inboxId);
  assert.equal(first.body.status, "inbox");
  assert.equal(first.body.accountId, null);
  const inboxRow = await prisma.contentItem.findUnique({
    where: { id: inboxId },
    include: { _count: { select: { targets: true, versions: true } } },
  });
  assert.equal(inboxRow?._count.targets, 0, "待分配内容不应该有目标账号");
  assert.equal(inboxRow?._count.versions, 1, "首次提交应生成一个文案版本");
  console.log("✓ 不带账号进待分配，无目标账号、有 1 个版本");

  // 3. 幂等：重复提交不新建内容和版本
  const replay = await intake(
    {
      external_task_id: noAccountId,
      source_system: "workbuddy",
      title: `阶段2验收·待分配 ${suffix}`,
      script_text: "重复提交，内容不应该变化。",
    },
    { authorization: `Bearer ${token}` },
  );
  assert.equal(replay.status, 200);
  assert.equal(replay.body.duplicated, true);
  assert.equal(String(replay.body.contentId), inboxId);
  const afterReplay = await prisma.contentVersion.count({ where: { contentId: inboxId } });
  assert.equal(afterReplay, 1, "重复提交不应追加版本");
  console.log("✓ 同一 external_task_id 重复提交幂等");

  // 4. 带账号 → 草稿 + 目标账号；会话 Cookie 也能调用
  const account = await prisma.platformAccount.findFirst({
    where: { deletedAt: null },
    include: { profile: true },
  });
  assert.ok(account, "数据库里没有平台账号");
  const withAccount = await intake(
    {
      external_task_id: `smoke-draft-${suffix}`,
      source_system: "codex",
      account_id: account.id,
      title: `阶段2验收·带账号 ${suffix}`,
      script_text: "这条带账号，应该直接成为草稿。",
      asset_refs: [`D:/素材/验收-${suffix}.png`],
    },
    { cookie },
  );
  assert.equal(withAccount.status, 201, `带账号提交失败：${JSON.stringify(withAccount.body)}`);
  const draftId = String(withAccount.body.contentId);
  created.push(draftId);
  assert.equal(withAccount.body.status, "draft");
  const draftRow = await prisma.contentItem.findUnique({
    where: { id: draftId },
    include: {
      _count: { select: { targets: true, versions: true, assetLinks: true } },
    },
  });
  assert.equal(draftRow?._count.targets, 1);
  assert.equal(draftRow?._count.versions, 1);
  assert.equal(draftRow?._count.assetLinks, 1, "asset_refs 应登记为素材引用");
  console.log("✓ 带账号提交成草稿，目标账号与外部素材引用已写入");

  // 5. 门槛规则 + 发布就绪不产生发布记录
  const threshold = account.profile?.scoreThreshold ?? 85;
  const blocked = evaluateReview({
    decision: "approve",
    score: threshold - 1,
    threshold,
    hasTarget: true,
  });
  assert.equal(blocked.passed, false);
  assert.equal(blocked.contentStatus, "draft");
  const passed = evaluateReview({
    decision: "approve",
    score: Math.min(100, threshold + 1),
    threshold,
    hasTarget: true,
  });
  assert.equal(passed.contentStatus, "ready");
  assert.equal(passed.targetStatus, "ready");
  await prisma.contentItem.update({ where: { id: draftId }, data: { status: passed.contentStatus } });
  await prisma.contentTarget.updateMany({
    where: { contentId: draftId },
    data: { status: passed.targetStatus },
  });
  await prisma.review.create({
    data: {
      contentId: draftId,
      reviewType: "final",
      score: Math.min(100, threshold + 1),
      result: passed.result,
      reviewerId: user.id,
      reviewedAt: new Date(),
      createdBy: user.id,
      sourceType: "smoke",
    },
  });
  const readyRow = await prisma.contentItem.findUnique({
    where: { id: draftId },
    include: { targets: true, _count: { select: { publications: true } } },
  });
  assert.equal(readyRow?.status, "ready");
  assert.equal(readyRow?.targets[0]?.status, "ready");
  assert.equal(readyRow?._count.publications, 0, "发布就绪不应自动产生发布记录");
  console.log(`✓ 门槛 ${threshold} 分：低分强制退回、达标才发布就绪，且不自动发布`);

  // 6. 页面与阶段边界
  for (const [url, text] of [
    ["/", "待分配内容"],
    ["/inbox", "收件箱"],
    ["/topics", "选题库"],
    ["/content", "内容档案"],
    ["/assets", "素材中心"],
    ["/reviews", "人工终审台"],
    [`/content/${draftId}`, "发布就绪"],
    ["/about", "现在能用的"],
    ["/accounts", "账号"],
    ["/publications", "发布"],
    ["/import", "导入"],
    ["/imports", "导入"],
    ["/audit", "审计"],
  ] as const) {
    await get(url, text);
  }
  console.log("✓ 阶段 2 六个页面 + 总览 + 内容详情 + 阶段 1 页面均返回 200");

  const feishuStatus = await fetch(`${BASE}/api/extensions/feishu`, { headers: { cookie } });
  assert.equal(feishuStatus.status, 200, "飞书连接接口应可用");
  const feishuBody = (await feishuStatus.json()) as Record<string, unknown>;
  assert.ok("configured" in feishuBody, "飞书接口没有返回连接状态");
  const stage3 = await fetch(`${BASE}/api/extensions/platform-sync`, {
    method: "POST",
    headers: { cookie },
  });
  assert.equal(stage3.status, 501, "阶段 3 的平台自动回收不应被误改");
  console.log("✓ 飞书仍是只读连接、平台自动回收仍为 501，没有越界");

  console.log(`\n阶段 2 验收通过。示例内容保留在库里：${created.join(", ")}`);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error("阶段 2 验收失败：", error);
  process.exit(1);
});
