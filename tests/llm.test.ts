import assert from "node:assert/strict";
import test from "node:test";
import {
  PROVIDER_SPECS,
  joinEndpoint,
  maskSecret,
  readActiveProviderId,
  readLlmSettings,
  toPublicSettings,
} from "../lib/llm/config";
import {
  buildRequest,
  classifyHttpError,
  parseChatResponse,
  scrubSecrets,
} from "../lib/llm/client";
import { LlmError } from "../lib/llm/types";

const ENV_WITH_KEY = {
  DEEPSEEK_API_KEY: "sk-fake-key-test-03456",
  LLM_PROVIDER: "deepseek",
};

function config(id: string, env: Record<string, string | undefined> = ENV_WITH_KEY) {
  const found = readLlmSettings(env).providers.find((provider) => provider.id === id);
  assert.ok(found, `缺少通道 ${id}`);
  return found;
}

test("密钥脱敏不回显原文", () => {
  assert.equal(maskSecret(""), "未配置");
  assert.equal(maskSecret("short"), "••••••••");
  assert.equal(maskSecret("   "), "未配置");
  const masked = maskSecret("sk-fake-key-test-03456");
  assert.ok(masked.startsWith("sk-"));
  assert.ok(masked.endsWith("3456"));
  assert.ok(!masked.includes("abcdefghijklmnop"));
});

test("端点拼接按协议分流且去掉多余斜杠", () => {
  assert.equal(joinEndpoint("http://127.0.0.1:11434/", "ollama"), "http://127.0.0.1:11434/api/chat");
  assert.equal(
    joinEndpoint("http://127.0.0.1:11434/v1", "openai"),
    "http://127.0.0.1:11434/v1/chat/completions",
  );
  assert.equal(joinEndpoint("https://api.deepseek.com", "openai"), "https://api.deepseek.com/chat/completions");
});

test("主通道非法值回退 deepseek，合法值生效", () => {
  assert.equal(readActiveProviderId({ LLM_PROVIDER: "not-a-provider" }), "deepseek");
  assert.equal(readActiveProviderId({}), "deepseek");
  assert.equal(readActiveProviderId({ LLM_PROVIDER: "ollama" }), "ollama");
});

test("五个通道的配置状态按是否需要密钥判定", () => {
  const settings = readLlmSettings(ENV_WITH_KEY);
  assert.equal(settings.providers.length, 5);
  assert.deepEqual(
    settings.providers.map((provider) => provider.id),
    PROVIDER_SPECS.map((spec) => spec.id),
  );
  assert.ok(settings.providers.find((p) => p.id === "deepseek")?.configured);
  assert.ok(settings.providers.find((p) => p.id === "ollama")?.configured, "本地模型不需要 key");
  assert.ok(settings.providers.find((p) => p.id === "openai_compat")?.configured, "兼容层替身不需要 key");
  assert.equal(settings.providers.find((p) => p.id === "gemini")?.configured, false);
  assert.equal(settings.providers.filter((p) => p.active).length, 1);
});

test("缺 key 的通道不误报已配置", () => {
  const settings = readLlmSettings({});
  assert.equal(settings.providers.find((p) => p.id === "deepseek")?.configured, false);
  assert.equal(settings.providers.find((p) => p.id === "deepseek")?.maskedKey, "未配置");
});

test("通用覆盖只作用于当前主通道", () => {
  const settings = readLlmSettings({ LLM_PROVIDER: "ollama", LLM_MODEL: "qwen3:14b" });
  assert.equal(settings.providers.find((p) => p.id === "ollama")?.model, "qwen3:14b");
  assert.equal(settings.providers.find((p) => p.id === "deepseek")?.model, "deepseek-flash");
});

test("传给浏览器的视图不含密钥原文与字段", () => {
  const publicView = toPublicSettings(readLlmSettings(ENV_WITH_KEY));
  const json = JSON.stringify(publicView);
  assert.ok(!json.includes("sk-fake-key-test-03456"));
  assert.ok(!json.includes("\"apiKey\""));
  assert.ok(publicView.providers.find((p) => p.id === "deepseek")?.maskedKey.startsWith("sk-"));
});

test("DeepSeek 默认关闭思考，显式开启时不带私有参数", () => {
  const deepseek = config("deepseek");
  const request = buildRequest(deepseek, [{ role: "user", content: "你好" }], { maxTokens: 64 });
  assert.equal(request.url, "https://api.deepseek.com/chat/completions");
  assert.equal(request.headers.Authorization, "Bearer sk-fake-key-test-03456");
  assert.deepEqual(request.body.thinking, { type: "disabled" });
  assert.equal(request.body.max_tokens, 64);
  assert.equal(request.body.stream, false);

  const thinking = buildRequest(deepseek, [{ role: "user", content: "你好" }], { thinking: true });
  assert.equal(thinking.body.thinking, undefined);
});

test("Ollama 走原生接口并强制 think:false，不带 Authorization", () => {
  const ollama = config("ollama");
  const request = buildRequest(ollama, [{ role: "user", content: "你好" }], { maxTokens: 32 });
  assert.equal(request.url, "http://127.0.0.1:11434/api/chat");
  assert.equal(request.headers.Authorization, undefined);
  assert.equal(request.body.think, false);
  assert.deepEqual(request.body.options, { num_predict: 32 });
});

test("通用兼容通道只发标准 OpenAI 字段", () => {
  const compat = config("openai_compat");
  const request = buildRequest(compat, [{ role: "user", content: "你好" }]);
  assert.equal(request.url, "http://127.0.0.1:11434/v1/chat/completions");
  assert.equal(request.headers.Authorization, undefined);
  assert.equal(request.body.thinking, undefined);
  assert.equal(request.body.max_tokens, 512);
});

test("OpenAI 响应把正文与思考分开，usage 正确解析", () => {
  const parsed = parseChatResponse("openai", {
    model: "deepseek-flash",
    choices: [
      {
        message: {
          role: "assistant",
          content: "可用",
          reasoning_content: "我先想想用户要什么",
        },
      },
    ],
    usage: { prompt_tokens: 9, completion_tokens: 1, total_tokens: 10 },
  });
  assert.equal(parsed.text, "可用");
  assert.equal(parsed.reasoning, "我先想想用户要什么");
  assert.deepEqual(parsed.usage, { promptTokens: 9, completionTokens: 1, totalTokens: 10 });
});

test("只有思考没有正文时判为 thinking_only，绝不把思考当正文", () => {
  assert.throws(
    () =>
      parseChatResponse("openai", {
        choices: [{ message: { content: "", reasoning: "我想想……" } }],
      }),
    (error: unknown) => error instanceof LlmError && error.code === "thinking_only",
  );
});

test("Ollama 原生响应按 eval_count 统计 token", () => {
  const parsed = parseChatResponse("ollama", {
    model: "qwen3:8b",
    message: { role: "assistant", content: "可用" },
    prompt_eval_count: 22,
    eval_count: 2,
  });
  assert.equal(parsed.text, "可用");
  assert.deepEqual(parsed.usage, { promptTokens: 22, completionTokens: 2, totalTokens: 24 });
});

test("HTTP 错误分类与密钥擦除", () => {
  assert.equal(classifyHttpError(401, "bad key").code, "invalid_key");
  assert.equal(classifyHttpError(429, "slow down").code, "rate_limited");
  assert.equal(classifyHttpError(404, "not found").code, "model_not_found");
  assert.equal(classifyHttpError(500, "oops").code, "upstream_error");
  assert.ok(!scrubSecrets("error sk-fake-key-test-03456", ["sk-fake-key-test-03456"]).includes("abcdefgh"));
});
