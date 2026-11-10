import { chat } from "./client";
import { readLlmSettings } from "./config";
import {
  LlmError,
  type ProbeReport,
  type ProbeResult,
  type ProbeState,
  type ProviderConfig,
  type ProviderId,
} from "./types";

export type { ProbeReport, ProbeResult, ProbeState } from "./types";

/** 探针故意用极短的输出，验证「能连通 + 能拿到正文」，不烧钱。 */
export const PROBE_PROMPT = "只回复两个字：可用";

function baseResult(config: ProviderConfig, state: ProbeState): ProbeResult {
  return {
    id: config.id,
    label: config.label,
    role: config.role,
    note: config.note,
    state,
    active: config.active,
    endpoint: config.endpoint,
    model: config.model,
    maskedKey: config.maskedKey,
    latencyMs: null,
    preview: "",
    reasoning: "",
    usage: null,
  };
}

export async function runProbe(config: ProviderConfig): Promise<ProbeResult> {
  if (!config.configured) {
    return {
      ...baseResult(config, "not_configured"),
      message: "未配置，没有发起调用",
      hint: `需要 ${config.envPrefix}_API_KEY（及可选 ${config.envPrefix}_BASE_URL / _MODEL）。`,
    };
  }

  try {
    const result = await chat(
      config,
      [{ role: "user", content: PROBE_PROMPT }],
      { maxTokens: 64, thinking: false, timeoutMs: 90_000 },
    );
    return {
      ...baseResult(config, "ok"),
      latencyMs: result.latencyMs,
      preview: result.text.slice(0, 120),
      reasoning: result.reasoning.slice(0, 120),
      usage: result.usage,
    };
  } catch (error) {
    const failure =
      error instanceof LlmError
        ? error
        : new LlmError("upstream_error", error instanceof Error ? error.message : String(error));
    return {
      ...baseResult(config, "error"),
      code: failure.code,
      message: failure.message,
      hint: failure.hint,
    };
  }
}

/**
 * 远程通道并行、本地两个通道串行：16GB 显存下避免同时加载两个 Ollama 模型。
 * 未配置的通道直接标 not_configured，不伪造成功。
 */
export async function runAllProbes(): Promise<ProbeReport> {
  const started = Date.now();
  const { activeId, providers } = readLlmSettings();
  const byId = new Map(providers.map((provider) => [provider.id, provider]));
  const get = (id: ProviderId) => byId.get(id) as ProviderConfig;

  const remote = await Promise.all([runProbe(get("deepseek")), runProbe(get("gemini"))]);
  const localNative = await runProbe(get("ollama"));
  const localCompat = await runProbe(get("openai_compat"));
  const results = [remote[0], localNative, localCompat, remote[1]];

  return {
    checkedAt: new Date().toISOString(),
    activeId,
    durationMs: Date.now() - started,
    results,
  };
}

/** 页面上的事实说明，避免再把「会员额度」当成可填进接口的密钥。 */
export const MEMBERSHIP_FACTS = [
  {
    label: "会员订阅 ≠ API 额度",
    text: "ChatGPT / Google AI 会员是登录态权益，API key 是独立按量计费的两本账。工作台只认 API key，没有「填会员账号」这个字段。",
  },
  {
    label: "ChatGPT Pro",
    text: "部分 Pro 档含等额月度 API credits，需要在 Billing 手动领取，且官方明确不覆盖 Codex via API keys；领到后生成 API key 填进 OPENAI_COMPAT_* 即可。",
  },
  {
    label: "Gemini",
    text: "Google AI Pro / Ultra 提升的是 Gemini CLI 的每日请求上限，不是 API key 额度。要用 Gemini 接口得单独申请 GEMINI_API_KEY。",
  },
  {
    label: "不做的事",
    text: "不 spawn CLI 子进程蹭登录态、不抓 cookie 模拟客户端：交互式登录无人值守不稳，且踩服务条款边界。",
  },
] as const;

/** 阶段 B 的落点，写在这里保证页面与 README 说的是同一件事。 */
export const NEXT_STAGE = [
  "搬现有 10 个 Skill 的解析与「缺 ## 小节自动补写一次」校验，提示词文件继续共享，不从 Next.js spawn Python。",
  "生成的正文一律落成 content_items(draft) + content_versions(v1)，不自动发布、不绕过 85 分人工终审。",
  "新增 generation_runs 记录 provider / model / prompt hash / tokens / 耗时 / 成本；复用 external_task_id 幂等防重复点。",
  "本地 bge-m3 做对标检索与去重，飞书 07_对标作品 340 行做上下文注入。",
] as const;
