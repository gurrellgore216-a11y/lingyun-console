/**
 * 内容生成的模型接入类型。阶段 A 只负责「能调通」，不负责写稿。
 *
 * 协议只有两种：OpenAI 兼容的 /chat/completions 与 Ollama 原生 /api/chat。
 * 五个通道是五份配置，不是五套实现；切换只改 .env，不改代码。
 */

export const PROVIDER_IDS = ["deepseek", "grok", "ollama", "openai_compat", "gemini"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export type ProviderProtocol = "openai" | "ollama";

export type ProviderSpec = {
  id: ProviderId;
  label: string;
  /** 在本工作台里的分工，不是模型厂商的宣传语。 */
  role: string;
  envPrefix: string;
  defaultBaseUrl: string;
  defaultModel: string;
  /** 没有 key 是否仍可调用（Ollama 与本地兼容层替身可以）。 */
  requiresKey: boolean;
  protocol: ProviderProtocol;
  note: string;
};

export type ProviderConfig = ProviderSpec & {
  baseUrl: string;
  model: string;
  apiKey: string;
  /** 只用于页面展示，永远不是原文。 */
  maskedKey: string;
  keyConfigured: boolean;
  /** 有 key（或不需要 key）且地址、模型齐备。 */
  configured: boolean;
  endpoint: string;
  active: boolean;
};

export type LlmSettings = {
  activeId: ProviderId;
  providers: ProviderConfig[];
};

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type ChatOptions = {
  /** 生成上限。推理模型关掉思考时 64 就够；写稿时调大。 */
  maxTokens?: number;
  /** true 让推理模型默认思考；false / 不传则尽量关闭思考。 */
  thinking?: boolean;
  timeoutMs?: number;
};

export type TokenUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
};

export type ChatResult = {
  text: string;
  model: string;
  latencyMs: number;
  usage: TokenUsage;
  /** 推理模型单独返回的思考内容，不混入正文。 */
  reasoning: string;
};

export type LlmErrorCode =
  | "unconfigured"
  | "invalid_key"
  | "rate_limited"
  | "model_not_found"
  | "permission"
  | "upstream_error"
  | "unreachable"
  | "timeout"
  | "thinking_only"
  | "empty_response"
  | "bad_response";

export class LlmError extends Error {
  constructor(
    public readonly code: LlmErrorCode,
    message: string,
    public readonly status?: number,
    public readonly hint?: string,
  ) {
    super(message);
    this.name = "LlmError";
  }
}

export const EMPTY_USAGE: TokenUsage = {
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
};

/** 传给浏览器的安全视图：没有任何密钥原文。 */
export type PublicProviderView = Omit<ProviderConfig, "apiKey">;

/** 体检结果：客户端组件只引这些类型，不触碰任何含 process.env 的服务端模块。 */
export type ProbeState = "ok" | "error" | "not_configured";

export type ProbeResult = {
  id: ProviderId;
  label: string;
  role: string;
  note: string;
  state: ProbeState;
  active: boolean;
  endpoint: string;
  model: string;
  maskedKey: string;
  latencyMs: number | null;
  preview: string;
  reasoning: string;
  usage: TokenUsage | null;
  code?: LlmErrorCode;
  message?: string;
  hint?: string;
};

export type ProbeReport = {
  checkedAt: string;
  activeId: ProviderId;
  durationMs: number;
  results: ProbeResult[];
};
