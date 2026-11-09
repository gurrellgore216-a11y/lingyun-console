import { mkdir } from "node:fs/promises";
import puppeteer from "puppeteer-core";

const base = process.env.APP_URL || "http://127.0.0.1:43123";
const shots = "/tmp/lingyun-shots";

async function main() {
  await mkdir(shots, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: "/usr/local/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  await page.setViewport({ width: 1280, height: 900 });

  const text = () => page.evaluate(() => document.body.innerText);
  await page.goto(`${base}/login`, { waitUntil: "networkidle0" });
  await page.type("#username", "operator");
  await page.type("#password", "lingyun-demo");
  await Promise.all([
    page.waitForFunction(() => location.pathname === "/"),
    page.click("button[type=submit]"),
  ]);
  await page.waitForFunction(() => document.body.innerText.includes("管理账号"));
  const dash = await text();
  if (!dash.includes("10")) throw new Error(`总览没有看到账号数 10\n${dash.slice(0, 800)}`);
  if (!dash.includes("所选日期发布")) throw new Error("总览缺少发布数卡片");
  await page.screenshot({ path: `${shots}/01-dashboard.png`, fullPage: true });

  await page.setViewport({ width: 390, height: 844 });
  await page.screenshot({ path: `${shots}/02-dashboard-mobile.png`, fullPage: true });
  await page.setViewport({ width: 1280, height: 900 });

  await page.click("a[href='/accounts']");
  await page.waitForFunction(() => document.body?.innerText.includes("个平台账号"));
  const accounts = await text();
  for (const name of ["狠人思维库", "阿塔来了", "城南食记", "凌晨电台"]) {
    if (!accounts.includes(name)) throw new Error(`账号中心缺少 ${name}`);
  }
  await page.screenshot({ path: `${shots}/03-accounts.png`, fullPage: true });

  const accountLink = await page.$("a[href^='/accounts/']");
  if (!accountLink) throw new Error(`没有账号详情链接\n${accounts.slice(0, 1200)}`);
  const href = await accountLink.evaluate((node) => (node as HTMLAnchorElement).getAttribute("href"));
  await page.goto(`${base}${href}?from=2026-11-08&to=2026-11-08`, { waitUntil: "networkidle0" });
  const detail = await text();
  if (!detail.includes("2026-11-08")) throw new Error("账号详情没有按发布日期筛选");
  await page.screenshot({ path: `${shots}/04-account-day.png`, fullPage: true });

  await page.goto(`${base}/publications?from=2026-11-08&to=2026-11-08`, { waitUntil: "networkidle0" });
  const pubs = await text();
  if (!pubs.includes("决定之前先写下你不愿承认的代价")) throw new Error("11 月 8 日列表缺少抖音作品");
  if (!pubs.includes("清晨第一锅高汤")) throw new Error("凌晨 2 点的作品没有落在 11 月 8 日");
  const pubHref = await page.$eval("a[href^='/publications/']", (node) => (node as HTMLAnchorElement).getAttribute("href"));
  await page.goto(`${base}${pubHref}`, { waitUntil: "networkidle0" });
  await page.screenshot({ path: `${shots}/05-publication.png`, fullPage: true });

  await page.goto(`${base}/publications?from=2026-11-05&to=2026-11-05`, { waitUntil: "networkidle0" });
  const zeroLink = await page.evaluate(() => {
    const link = [...document.querySelectorAll("a")].find((item) => item.textContent?.includes("深夜食堂"));
    return link?.getAttribute("href") ?? null;
  });
  if (!zeroLink) throw new Error("没有找到点赞为 0 的作品");
  await page.goto(`${base}${zeroLink}`, { waitUntil: "networkidle0" });
  const metricText = await text();
  if (!metricText.includes("未提供")) throw new Error("空评论没有显示为未提供");
  if (!metricText.includes("0")) throw new Error("明确的 0 没有保留");
  await page.screenshot({ path: `${shots}/06-null-vs-zero.png`, fullPage: true });

  await page.goto(`${base}/import`, { waitUntil: "networkidle0" });
  const accountId = await page.$eval("#import-account", (element) => {
    const select = element as HTMLSelectElement;
    const option = [...select.options].find((item) => item.value);
    if (!option) throw new Error("没有可选账号");
    return option.value;
  });
  await page.select("#import-account", accountId);
  const file = await page.$("input[type=file]");
  if (!file) throw new Error("没有上传控件");
  await file.uploadFile("/workspace/samples/history-import-sample.csv");
  await Promise.all([
    page.waitForFunction(() => location.pathname.startsWith("/imports/"), { timeout: 20000 }),
    page.click("#upload-button"),
  ]);
  const preview = await text();
  if (!preview.includes("失败")) throw new Error("导入结果没有分开失败行");
  if (!preview.includes("重复")) throw new Error("重复导入没有识别为重复");
  await page.screenshot({ path: `${shots}/07-import-preview.png`, fullPage: true });

  await browser.close();
  console.log("界面冒烟通过");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
