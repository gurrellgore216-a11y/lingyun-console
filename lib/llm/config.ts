import {
  PROVIDER_IDS,
  type LlmSettings,
  type ProviderConfig,
  type ProviderId,
  type ProviderSpec,
  type PublicProviderView,
} from "./types";

export type { PublicProviderView } from "./types";

/**
 * 五个通道的默认配置。env 同名前缀可以逐项覆盖。
 * 本机 openai_compat 默认指向 Ollama 的 /v1 兼容层，仅用于验证通用适配器；
 * 换成 OpenAI / Gemini 官方地址并填 API key 即可切到云端。
 */
export const PROVIDER_SPECS: readonly ProviderSpec[] = [
  {
    id: "deepseek",
    label: "DeepSeek API",
    role: "主写通道：拆解、起标题、改写、口播等中文长文终稿",
    envPrefix: "DEEPSEEK",
    defaultBaseUrl: "https://api.deepseek.com",
    defaultModel: "deepseek-flash",
    requiresKey: true,
    protocol: "openai",
    note: "与你现有 Obsidian / 网页版工作台共用同一个 key 和 deepseek-flash 模型，按量计费。",
  },
  {
    id: "grok",
    label: "Grok API (xAI)",
    role: "第二主写通道：长文改稿、结构化拆解、英文稿直出",
    envPrefix: "GROK",
    defaultBaseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-4",
    requiresKey: true,
    protocol: "openai",
    note: "xAI 官方接口与 OpenAI 兼容，只换 base url 和 key。模型名按账号可用性改成 grok-4 / grok-4-fast 等。",
  },
  {
    id: "ollama",
    label: "本地 Ollama（原生接口）",
    role: "辅助通道：分类打标、字段抽取、初筛打分、断网兜底",
    envPrefix: "OLLAMA",
    defaultBaseUrl: "http://127.0.0.1:11434",
    defaultModel: "qwen3:8b",
    requiresKey: false,
    protocol: "ollama",
    note: "走 /api/chat 并强制 think:false。qwen3 默认思考会污染结构化输出，原生接口才能关掉。",
  },
  {
    id: "openai_compat",
    label: "OpenAI 兼容通用通道",
    role: "预留通道：将来接 OpenAI / 其它兼容服务；当前用本地 /v1 兼容层做替身验证",
    envPrefix: "OPENAI_COMPAT",
    defaultBaseUrl: "http://127.0.0.1:11434/v1",
    defaultModel: "qwen2.5vl:latest",
    requiresKey: false,
    protocol: "openai",
    note: "本机替身模型用非推理的 qwen2.5vl，避免 qwen3 思考占满 max_tokens 导致误判。",
  },
  {
    id: "gemini",
    label: "Gemini API",
    role: "可选通道：只有单独申请 Gemini API key 时才启用",
    envPrefix: "GEMINI",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-flash",
    requiresKey: true,
    protocol: "openai",
    note: "Google AI Pro / Ultra 会员提升的是 Gemini CLI 登录态额度，不是 API key 额度。",
  },
] as const;

/** 不绑死 NodeJS.ProcessEnv：Next.js 的类型扩展要求 NODE_ENV，测试里造的字典没法直接传。 */
export type EnvBag = Record<string, string | undefined>;

/** 只留极小片段用于人工核对，任何情况下都不回显完整密钥。 */
export function maskSecret(value: string): string {
  const key = value.trim();
  if (!key) return "未配置";
  if (key.length <= 8) return "••••••••";
  return `${key.slice(0, 3)}••••${key.slice(-4)}`;
}

function envValue(env: EnvBag, name: string, fallback = ""): string {
  const raw = env[name];
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  return raw.trim().replace(/^["']|["']$/g, "");
}

export function joinEndpoint(baseUrl: string, protocol: ProviderSpec["protocol"]): string {
  const base = baseUrl.replace(/\/+$/, "");
  return protocol === "ollama" ? `${base}/api/chat` : `${base}/chat/completions`;
}

export function readActiveProviderId(env: EnvBag = process.env): ProviderId {
  const raw = envValue(env, "LLM_PROVIDER", "deepseek");
  return (PROVIDER_IDS as readonly string[]).includes(raw)
    ? (raw as ProviderId)
    : "deepseek";
}

function buildProviderConfig(
  spec: ProviderSpec,
  activeId: ProviderId,
  env: EnvBag,
): ProviderConfig {
  let baseUrl = envValue(env, `${spec.envPrefix}_BASE_URL`, spec.defaultBaseUrl);
  let model = envValue(env, `${spec.envPrefix}_MODEL`, spec.defaultModel);
  let apiKey = envValue(env, `${spec.envPrefix}_API_KEY`);

  // 通用覆盖只作用于当前主通道，方便用三个变量快速切换。
  if (spec.id === activeId) {
    baseUrl = envValue(env, "LLM_BASE_URL", baseUrl);
    model = envValue(env, "LLM_MODEL", model);
    apiKey = envValue(env, "LLM_API_KEY", apiKey);
  }

  const keyConfigured = Boolean(apiKey);
  return {
    ...spec,
    baseUrl,
    model,
    apiKey,
    maskedKey: maskSecret(apiKey),
    keyConfigured,
    configured: Boolean(baseUrl && model && (!spec.requiresKey || keyConfigured)),
    endpoint: joinEndpoint(baseUrl, spec.protocol),
    active: spec.id === activeId,
  };
}

/** 页面与体检都读这里；返回值里含原文 key，仅服务端使用，绝不传给客户端组件。 */
export function readLlmSettings(env: EnvBag = process.env): LlmSettings {
  const activeId = readActiveProviderId(env);
  return {
    activeId,
    providers: PROVIDER_SPECS.map((spec) => buildProviderConfig(spec, activeId, env)),
  };
}

export function toPublicSettings(settings: LlmSettings): {
  activeId: ProviderId;
  providers: PublicProviderView[];
} {
  return {
    activeId: settings.activeId,
    providers: settings.providers.map((provider) => {
      const view: Partial<ProviderConfig> = { ...provider };
      delete view.apiKey;
      return view as PublicProviderView;
    }),
  };
}
