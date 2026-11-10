import {
  EMPTY_USAGE,
  LlmError,
  type ChatMessage,
  type ChatOptions,
  type ChatResult,
  type ProviderConfig,
  type ProviderProtocol,
  type TokenUsage,
} from "./types";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** 上游错误正文里若意外带回密钥，先抹掉再写进错误信息或页面。 */
export function scrubSecrets(text: string, secrets: readonly string[]): string {
  let safe = text;
  for (const secret of secrets) {
    if (secret && secret.length >= 6) safe = safe.split(secret).join("***");
  }
  return safe;
}

export type BuiltRequest = {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
};

/**
 * 构造请求。纯函数，便于单测覆盖「关思考」这类容易踩坑的细节。
 * - Ollama 原生：/api/chat + think:false（/v1 兼容层实测不支持 think 参数）
 * - DeepSeek：thinking:{type:"disabled"} 实测有效，省掉推理 token
 * - 其它 OpenAI 兼容服务：只发标准字段，不猜厂商私有参数
 */
export function buildRequest(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions = {},
): BuiltRequest {
  const maxTokens = options.maxTokens ?? 512;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

  const body: Record<string, unknown> =
    config.protocol === "ollama"
      ? {
          model: config.model,
          messages,
          stream: false,
          think: options.thinking === true,
          options: { num_predict: maxTokens },
        }
      : {
          model: config.model,
          messages,
          stream: false,
          max_tokens: maxTokens,
        };

  if (config.protocol === "openai" && config.id === "deepseek" && options.thinking !== true) {
    body.thinking = { type: "disabled" };
  }

  return { url: config.endpoint, headers, body };
}

/**
 * 解析响应。推理模型把正文放 content、思考放 reasoning_content / reasoning；
 * 两者都要单独取，绝不能把思考当正文（否则会生成一堆「我想想」）。
 */
export function parseChatResponse(
  protocol: ProviderProtocol,
  raw: unknown,
): Omit<ChatResult, "latencyMs"> {
  const data = asRecord(raw);
  if (!data) throw new LlmError("bad_response", "上游返回的不是 JSON 对象");

  let text = "";
  let reasoning = "";
  let model = "";
  let usage: TokenUsage = { ...EMPTY_USAGE };

  if (protocol === "ollama") {
    const upstreamError = str(data.error);
    if (upstreamError) throw new LlmError("upstream_error", `本地模型报错：${upstreamError}`);
    const message = asRecord(data.message);
    text = str(message?.content);
    reasoning = str(message?.thinking);
    model = str(data.model);
    const prompt = num(data.prompt_eval_count);
    const completion = num(data.eval_count);
    usage = { promptTokens: prompt, completionTokens: completion, totalTokens: prompt + completion };
  } else {
    const choices = Array.isArray(data.choices) ? data.choices : [];
    const message = asRecord(asRecord(choices[0])?.message);
    text = str(message?.content);
    reasoning = str(message?.reasoning_content) || str(message?.reasoning);
    model = str(data.model);
    const rawUsage = asRecord(data.usage);
    usage = {
      promptTokens: num(rawUsage?.prompt_tokens),
      completionTokens: num(rawUsage?.completion_tokens),
      totalTokens: num(rawUsage?.total_tokens),
    };
  }

  if (!text && reasoning) {
    throw new LlmError(
      "thinking_only",
      "模型只输出了思考内容，正文为空（推理把 token 额度吃光了）",
      undefined,
      "调大 max_tokens；DeepSeek 用 thinking:false 关闭思考，Ollama 走原生 /api/chat 并 think:false。",
    );
  }
  if (!text) throw new LlmError("empty_response", "模型没有输出正文", undefined, "检查模型名与 prompt。");

  return { text, reasoning, model, usage };
}

export function classifyHttpError(status: number, safeBody: string): LlmError {
  const detail = safeBody.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 220);
  const suffix = detail ? `：${detail}` : "";
  if (status === 401) {
    return new LlmError("invalid_key", `API key 无效或未授权${suffix}`, status, "核对 .env 里的 key，改完重启 npm run dev。");
  }
  if (status === 403) {
    return new LlmError("permission", `接口拒绝访问${suffix}`, status, "检查账号权限、余额或该 API 是否对当前 key 开放。");
  }
  if (status === 429) {
    return new LlmError("rate_limited", `触发限流${suffix}`, status, "稍后重试，或降低并发与调用频率。");
  }
  if (status === 404) {
    return new LlmError("model_not_found", `地址或模型不存在${suffix}`, status, "核对 BASE_URL 末尾是否多写了 /chat/completions，以及模型名。");
  }
  return new LlmError("upstream_error", `上游返回 HTTP ${status}${suffix}`, status, "先看上游服务状态，再重试。");
}

/** 真实调用一次。任何返回与错误都不含密钥原文。 */
export async function chat(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions = {},
): Promise<ChatResult> {
  if (!config.configured) {
    throw new LlmError(
      "unconfigured",
      `${config.label} 还没配置完整`,
      undefined,
      `在 .env 里补 ${config.envPrefix}_API_KEY / _BASE_URL / _MODEL，改完重启 npm run dev。`,
    );
  }

  const { url, headers, body } = buildRequest(config, messages, options);
  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
      cache: "no-store",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const safe = scrubSecrets(message, [config.apiKey]);
    if (/timeout|abort/i.test(message)) {
      throw new LlmError("timeout", `${config.label} 调用超时：${safe}`, undefined, "模型冷加载会慢，调大 timeoutMs 后重试。");
    }
    throw new LlmError("unreachable", `连不上 ${config.label}：${safe}`, undefined, "检查地址、网络，以及 Ollama 是否已在 11434 启动。");
  }

  const latencyMs = Date.now() - started;
  const rawText = await response.text();
  const safeText = scrubSecrets(rawText, [config.apiKey]);
  if (!response.ok) throw classifyHttpError(response.status, safeText);

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new LlmError("bad_response", `${config.label} 返回的不是 JSON：${safeText.slice(0, 160)}`);
  }

  const result = parseChatResponse(config.protocol, parsed);
  return { ...result, model: result.model || config.model, latencyMs };
}
