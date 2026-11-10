/**
 * 阶段 A 模型接入的本机验收：真实打 HTTP + 真实调模型，不伪造结果。
 * 前置：npm run dev 已在 43123 运行，且 .env 已配置 LLM_*。
 * 运行：npm run smoke:llm
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ProbeReport } from "../lib/llm/types";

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

  try {
    const user = await prisma.user.findFirst();
    assert.ok(user, "数据库里没有用户，先跑 npm run db:seed");
    const cookieValue = await signSession({
      id: user.id,
      username: user.username,
      displayName: user.displayName,
    });
    const cookie = `${SESSION_COOKIE}=${cookieValue}`;
    const apiKey = process.env.DEEPSEEK_API_KEY ?? "";
    assert.ok(apiKey.length >= 10, ".env 没有 DEEPSEEK_API_KEY，先配置再验收");

    const health = await fetch(`${BASE}/api/health`);
    assert.equal(health.status, 200, "健康检查没通过，先启动 npm run dev");

    // 1. 未登录不能触发体检；GET 不允许。
    const anonymous = await fetch(`${BASE}/api/llm/probe`, { method: "POST" });
    assert.equal(anonymous.status, 401, "未登录的体检请求应被 proxy 拦截");
    const wrongMethod = await fetch(`${BASE}/api/llm/probe`, { headers: { cookie } });
    assert.equal(wrongMethod.status, 405, "GET 不应触发真实模型调用");
    console.log("✓ 鉴权与方法限制：未登录 401、GET 405");

    // 2. 页面可见且不泄露密钥。
    const pageResponse = await fetch(`${BASE}/settings/llm`, { headers: { cookie } });
    assert.equal(pageResponse.status, 200, "/settings/llm 应返回 200");
    const page = await pageResponse.text();
    for (const text of ["模型接入与连通性", "当前主通道", "通道配置", "会员订阅能不能填进来用"]) {
      assert.ok(page.includes(text), `页面缺少「${text}」`);
    }
    assert.ok(page.includes("deepseek-flash"), "页面没有显示主通道模型");
    assert.ok(page.includes("••••"), "页面应显示脱敏后的密钥");
    assert.ok(!page.includes(apiKey), "页面泄露了密钥原文");
    assert.ok(!page.includes(`Bearer ${apiKey}`), "页面泄露了 Authorization 头");
    console.log("✓ /settings/llm 渲染正确，密钥只以脱敏形式出现");

    // 3. 真实体检：四个通道各按配置状态给出结论。
    const probeResponse = await fetch(`${BASE}/api/llm/probe`, {
      method: "POST",
      headers: { cookie, "Content-Type": "application/json" },
    });
    const bodyText = await probeResponse.text();
    assert.equal(probeResponse.status, 200, `体检接口失败：${bodyText.slice(0, 300)}`);
    assert.ok(!bodyText.includes(apiKey), "体检响应泄露了密钥原文");
    const report = JSON.parse(bodyText) as ProbeReport;
    assert.equal(report.results.length, 4, "应返回四个通道的体检结果");
    assert.equal(report.activeId, "deepseek", "主通道应为 deepseek");

    const byId = new Map(report.results.map((result) => [result.id, result]));
    for (const id of ["deepseek", "ollama", "openai_compat"] as const) {
      const result = byId.get(id);
      assert.equal(result?.state, "ok", `${id} 没有调通：${result?.message} ${result?.hint ?? ""}`);
      assert.ok(result?.preview, `${id} 没有返回正文`);
      assert.ok((result?.latencyMs ?? 0) > 0, `${id} 没有记录耗时`);
    }
    const gemini = byId.get("gemini");
    assert.equal(gemini?.state, "not_configured", "未填 GEMINI_API_KEY 时不得伪造成功");

    console.log(`✓ 四个通道体检完成，耗时 ${(report.durationMs / 1000).toFixed(1)}s`);
    for (const result of report.results) {
      const extra =
        result.state === "ok"
          ? `${(result.latencyMs! / 1000).toFixed(2)}s · 回复「${result.preview}」 · ${result.usage?.totalTokens ?? 0} tokens`
          : result.message;
      console.log(`  - ${result.id.padEnd(14)} ${result.state.padEnd(15)} ${extra}`);
    }

    // 4. 页面按钮是服务端原生表单：?probe=1 时在服务端真实跑一遍并渲染结果。
    const probePageResponse = await fetch(`${BASE}/settings/llm?probe=1`, { headers: { cookie } });
    assert.equal(probePageResponse.status, 200, "带 probe=1 的页面应返回 200");
    const probePage = await probePageResponse.text();
    assert.ok(probePage.includes("实测结果"), "体检页没有渲染实测结果卡");
    assert.ok(probePage.includes("个通道连通"), "体检页没有显示通道连通数");
    assert.ok(!probePage.includes(apiKey), "体检页泄露了密钥原文");
    console.log("✓ /settings/llm?probe=1 服务端真实体检并渲染结果（不依赖客户端 JS）");

    console.log("✓ 全绿：三条通道真实连通、未配置通道如实标注、页面与接口均不泄露密钥");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
