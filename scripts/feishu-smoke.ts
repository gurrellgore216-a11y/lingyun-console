/**
 * 飞书连接体检的本机验收：真实打 HTTP，不伪造结果。
 * 前置：npm run dev 已在 43123 运行。
 * 运行：npx tsx scripts/feishu-smoke.ts
 *
 * 重点回归：URL 带 ok=1 也不能再显示「已连接」假状态（用户截图里的 bug）。
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { REGISTERED_BASES } from "../lib/feishu/known-bases";

const BASE = process.env.APP_URL || "http://127.0.0.1:43123";

async function loadEnv() {
  const raw = await readFile(path.join(process.cwd(), ".env"), "utf8");
  for (const line of raw.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

async function main() {
  await loadEnv();
  const { prisma } = await import("../lib/db");
  const { SESSION_COOKIE, signSession } = await import("../lib/session-token");

  const user = await prisma.user.findFirst();
  assert.ok(user, "数据库里没有用户，先跑 npm run db:seed");
  const cookieValue = await signSession({
    id: user.id,
    username: user.username,
    displayName: user.displayName,
  });
  const cookie = `${SESSION_COOKIE}=${cookieValue}`;

  const health = await fetch(`${BASE}/api/health`);
  assert.equal(health.status, 200, "健康检查没通过，先启动 npm run dev");

  // 等价于在页面点一次「重新测试连接」：把库里旧版遗留的假 connected 刷成真实结论。
  const before = (await (
    await fetch(`${BASE}/api/extensions/feishu`, { headers: { cookie } })
  ).json()) as { appId: string | null };
  if (before.appId) {
    const refresh = await fetch(`${BASE}/api/extensions/feishu`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ action: "save_and_test", appId: before.appId }),
    });
    assert.equal(refresh.status, 200, `重新测试连接失败：${await refresh.text()}`);
    console.log("✓ 重新测试连接走通，数据库结论已刷新");
  }

  const api = await fetch(`${BASE}/api/extensions/feishu`, { headers: { cookie } });
  assert.equal(api.status, 200, "飞书状态接口应返回 200");
  const data = (await api.json()) as {
    configured: boolean;
    connected: boolean;
    level: string;
    gates: { id: string; state: string }[];
    missingScopes: string[];
    applyUrl: string | null;
    bases: unknown[];
  };
  assert.ok("configured" in data && "level" in data, "接口没返回体检字段");
  assert.equal(data.gates.length, 5, "打通标准应该是五关");
  assert.equal(data.connected, data.level === "connected", "connected 必须等于实时体检结论");
  console.log(`✓ 接口体检结论 ${data.level}，五关齐全，connected 与 level 一致`);

  const get = async (url: string) => {
    const res = await fetch(`${BASE}${url}`, { headers: { cookie }, redirect: "manual" });
    assert.equal(res.status, 200, `GET ${url} 返回 ${res.status}`);
    return res.text();
  };

  const OLD_FAKE_SUCCESS = "连接成功。下面是当前应用能读到的多维表格。";
  for (const url of ["/feishu", "/feishu?ok=1", "/feishu?checked=1", "/feishu?diag=1"]) {
    const html = await get(url);
    assert.ok(html.includes("连接体检 · 打通标准"), `${url} 没有渲染体检卡`);
    assert.ok(!html.includes(OLD_FAKE_SUCCESS), `${url} 又出现旧版假成功文案`);
    assert.ok(html.includes("打通之后能拿到什么"), `${url} 没有说明打通形式与边界`);
  }
  console.log("✓ /feishu 四种参数都渲染体检卡，带 ok=1 也不再谎报连接成功");

  const page = await get("/feishu");
  if (data.level === "connected") {
    assert.ok(page.includes("飞书已打通（只读）"), "已打通时页面应显示只读打通标题");
    assert.ok(data.bases.length > 0, "已打通但一个 Base 都没有");
    assert.ok(page.includes(REGISTERED_BASES[0].name), "已登记的业务库没出现在页面列表里");
    assert.ok(page.includes("粘贴 Base app_token 直接打开"), "缺少 app_token 直达入口");
    const bizPage = await get(`/feishu?base=${encodeURIComponent(REGISTERED_BASES[0].appToken)}`);
    assert.ok(bizPage.includes("07_对标作品"), "业务库的数据表下拉没有出现，不能导入");
    console.log(`✓ 已打通：可见 ${data.bases.length} 个 Base，业务库已置顶、7 张表可选、支持 token 直达`);
  } else {
    assert.ok(!page.includes(">已连接</span>"), "没打通时仍显示「已连接」角标");
    assert.ok(page.includes("权限码（只读）"), "没打通时应给出权限修复清单");
    assert.ok(!page.includes("飞书已打通（只读）"), "没打通时标题不能说已打通");
    if (data.level === "scope_missing" || data.level === "table_scope_missing" || data.level === "record_scope_missing") {
      assert.ok(data.missingScopes.length > 0, "缺权限却没解析出权限码");
      assert.ok(data.applyUrl?.startsWith("https://open.feishu.cn/app/"), "缺权限却没给一键申请链接");
      console.log(`✓ ${data.level}：解析出 ${data.missingScopes.join(", ")}`);
      console.log(`  一键申请：${data.applyUrl}`);
    }
    if (data.level === "table_scope_missing") {
      assert.ok(page.includes("还差一组：多维表格读权限"), "中间态没有给出精确的下一步");
      console.log("✓ 中间态明确区分「能列 Base」与「能读表」，不再谎报已打通");
    }
  }

  const row = await prisma.integrationSetting.findUnique({ where: { provider: "feishu" } });
  if (row) {
    assert.equal(row.status, data.level, "数据库里的旧结论没跟上实时体检，点一次「重新测试连接」");
    console.log(`✓ 数据库结论与实时体检一致：${row.status}`);
  }

  console.log("\n飞书连接验收通过。");
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
