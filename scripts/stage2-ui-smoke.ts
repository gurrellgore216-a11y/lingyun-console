/**
 * 阶段 2 界面闭环验收：用本机 Edge 真实点击 server action 表单。
 * 前置：npm run dev 已在 43123 运行。运行：npx tsx scripts/stage2-ui-smoke.ts
 * 与 stage2-smoke.ts 的区别：这里验证的是表单提交与页面跳转，不只是 HTTP 接口。
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import puppeteer from "puppeteer-core";

const BASE = process.env.APP_URL || "http://127.0.0.1:43123";
const EDGE = process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";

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
  const token = process.env.INTAKE_API_TOKEN?.trim();
  assert.ok(token, ".env 缺少 INTAKE_API_TOKEN");

  const account = await prisma.platformAccount.findFirst({
    where: { deletedAt: null },
    include: { profile: true },
  });
  assert.ok(account, "没有平台账号");
  const threshold = account.profile?.scoreThreshold ?? 85;
  const suffix = Date.now().toString(36);

  // 先通过接口造一条待分配内容，再全部用界面操作走完流程。
  const res = await fetch(`${BASE}/api/extensions/content-intake`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      external_task_id: `ui-smoke-${suffix}`,
      source_system: "workbuddy",
      title: `界面验收·闭环 ${suffix}`,
      script_text: "这条内容会走完指派、送审、低分退回、达标就绪。",
    }),
  });
  assert.equal(res.status, 201, "接口造数据失败");
  const { contentId } = (await res.json()) as { contentId: string };
  assert.ok(contentId);

  const browser = await puppeteer.launch({
    executablePath: EDGE,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(25000);
    await page.setViewport({ width: 1280, height: 900 });

    await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
    await page.type("#username", process.env.AUTH_USERNAME || "operator");
    await page.type("#password", process.env.AUTH_PASSWORD || "lingyun-demo");
    await Promise.all([
      page.waitForFunction(() => location.pathname === "/"),
      page.click("button[type=submit]"),
    ]);
    console.log("✓ 登录成功");

    // 1. 收件箱指派账号
    await page.goto(`${BASE}/inbox`, { waitUntil: "networkidle0" });
    const marked = await page.evaluate((id) => {
      const input = [...document.querySelectorAll("input[name=contentId]")].find(
        (el) => (el as HTMLInputElement).value === id,
      );
      const form = input?.closest("form");
      if (!form) return false;
      form.id = "wb-test-form";
      return true;
    }, contentId);
    assert.ok(marked, "收件箱里没有找到这条待分配内容的表单");
    await page.select("#wb-test-form select[name=accountId]", account.id);
    await Promise.all([
      page.waitForFunction(() => location.search.includes("ok="), { timeout: 25000 }),
      page.click("#wb-test-form button[type=submit]"),
    ]);
    const row = await prisma.contentItem.findUnique({
      where: { id: contentId },
      include: { _count: { select: { targets: true } } },
    });
    assert.equal(row?.status, "draft", "指派后应变成草稿");
    assert.equal(row?._count.targets, 1, "指派后应有一条目标账号");
    console.log("✓ 收件箱指派：inbox → draft，写入目标账号");

    // 2. 内容详情提交终审
    await page.goto(`${BASE}/content/${contentId}`, { waitUntil: "networkidle0" });
    const hasSubmit = await page.evaluate(() => {
      const button = [...document.querySelectorAll("button[type=submit]")].find(
        (el) => el.textContent?.includes("提交人工终审"),
      );
      const form = button?.closest("form");
      if (!form) return false;
      form.id = "wb-test-form";
      return true;
    });
    assert.ok(hasSubmit, "内容详情没有提交审核按钮");
    await Promise.all([
      page.waitForFunction(() => location.pathname === "/reviews", { timeout: 25000 }),
      page.click("#wb-test-form button[type=submit]"),
    ]);
    const submitted = await prisma.contentItem.findUnique({ where: { id: contentId } });
    assert.equal(submitted?.status, "pending_review", "提交后应进入待审核");
    console.log("✓ 提交人工终审：draft → pending_review");

    // 3. 低分必须被门槛拦截
    await page.goto(`${BASE}/reviews`, { waitUntil: "networkidle0" });
    const markReview = async () =>
      page.evaluate((id) => {
        const input = [...document.querySelectorAll("input[name=contentId]")].find(
          (el) => (el as HTMLInputElement).value === id,
        );
        const form = input?.closest("form");
        if (!form) return false;
        form.id = "wb-test-form";
        return true;
      }, contentId);
    assert.ok(await markReview(), "审核台没有找到这条待审内容");
    await page.$eval("#wb-test-form input[name=score]", (el) => {
      (el as HTMLInputElement).value = "";
    });
    await page.type("#wb-test-form input[name=score]", String(threshold - 1));
    await Promise.all([
      page.waitForFunction(() => location.search.includes("error="), { timeout: 25000 }),
      page.click("#wb-test-form button[type=submit]"),
    ]);
    const blocked = await prisma.contentItem.findUnique({ where: { id: contentId } });
    assert.equal(blocked?.status, "draft", `低于门槛 ${threshold} 应退回草稿`);
    const blockedReview = await prisma.review.findFirst({
      where: { contentId },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(blockedReview?.result, "changes_requested", "低分应记为退回修改");
    console.log(`✓ 门槛拦截：${threshold - 1} 分被强制退回草稿并留下审核记录`);

    // 4. 再送审，达标分数进发布就绪
    await page.goto(`${BASE}/content/${contentId}`, { waitUntil: "networkidle0" });
    assert.ok(
      await page.evaluate(() => {
        const button = [...document.querySelectorAll("button[type=submit]")].find(
          (el) => el.textContent?.includes("提交人工终审"),
        );
        const form = button?.closest("form");
        if (!form) return false;
        form.id = "wb-test-form";
        return true;
      }),
      "退回后没有重新送审按钮",
    );
    await Promise.all([
      page.waitForFunction(() => location.pathname === "/reviews", { timeout: 25000 }),
      page.click("#wb-test-form button[type=submit]"),
    ]);
    await page.goto(`${BASE}/reviews`, { waitUntil: "networkidle0" });
    assert.ok(await markReview(), "重新送审后审核台没有这条内容");
    await page.$eval("#wb-test-form input[name=score]", (el) => {
      (el as HTMLInputElement).value = "";
    });
    await page.type("#wb-test-form input[name=score]", String(Math.min(100, threshold + 1)));
    await Promise.all([
      page.waitForFunction(() => location.search.includes("ok="), { timeout: 25000 }),
      page.click("#wb-test-form button[type=submit]"),
    ]);
    const ready = await prisma.contentItem.findUnique({
      where: { id: contentId },
      include: { _count: { select: { publications: true } } },
    });
    assert.equal(ready?.status, "ready", "达标后应发布就绪");
    assert.equal(ready?._count.publications, 0, "发布就绪不应自动产生发布记录");
    console.log(`✓ 达标 ${Math.min(100, threshold + 1)} 分：进入发布就绪，且没有自动发布`);
    console.log(`\n界面闭环验收通过。内容 ID ${contentId}`);
  } finally {
    await browser.close();
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("界面闭环验收失败：", error);
  process.exit(1);
});
