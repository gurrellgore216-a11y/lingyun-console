import { PageHeader } from "@/components/page-header";
import { LlmProbePanel } from "@/components/llm-probe";
import { readLlmSettings, toPublicSettings } from "@/lib/llm/config";
import { MEMBERSHIP_FACTS, NEXT_STAGE, runAllProbes } from "@/lib/llm/diagnostics";

export const dynamic = "force-dynamic";

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function LlmSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const settings = readLlmSettings();
  const view = toPublicSettings(settings);
  const active = view.providers.find((provider) => provider.active) ?? view.providers[0];
  // 只有点过按钮才真实调用模型，避免每次打开页面都花钱。
  const report = one(params.probe) === "1" ? await runAllProbes() : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="阶段 A · 内容生成"
        title="模型接入与连通性"
        description="四条通道统一成一套调用接口。本阶段只解决「能不能调通、谁来做主力」，还不写稿、不落业务数据、不自动发布。"
      />

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-medium">当前主通道</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "通道", value: active.label },
            { label: "模型", value: active.model },
            { label: "密钥", value: active.maskedKey },
            { label: "配置状态", value: active.configured ? "已配置（待实测）" : "未配置" },
          ].map((item) => (
            <div key={item.label} className="rounded-lg bg-background p-3 ring-1 ring-foreground/10">
              <p className="text-xs text-muted-foreground">{item.label}</p>
              <p className="mt-1 break-all text-sm font-medium">{item.value}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 break-all font-mono text-xs text-muted-foreground">{active.endpoint}</p>
        <p className="mt-3 text-xs text-muted-foreground">
          推荐分工：<span className="font-medium">deepseek-flash 主写中文长文</span>，本地 Ollama 做分类、抽取、初筛与断网兜底。
          切换主通道只改 .env 的 LLM_PROVIDER，不用改代码。
        </p>
      </section>

      <LlmProbePanel activeId={view.activeId} providers={view.providers} report={report} />

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-medium">会员订阅能不能填进来用</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          结论：不能。会员是登录态权益，API 是独立按量计费；工作台只认 API key，没有「填会员账号」这个字段。
        </p>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          {MEMBERSHIP_FACTS.map((fact) => (
            <div key={fact.label} className="rounded-lg bg-background p-3 ring-1 ring-foreground/10">
              <p className="text-sm font-medium">{fact.label}</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{fact.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-medium">下一步：阶段 B 才让内容真正生成</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
          {NEXT_STAGE.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="mt-3 rounded-lg bg-secondary px-3 py-2 text-xs leading-5 text-muted-foreground">
          边界：自动生成 ≠ 自动发布。生成结果一律是草稿，仍要过现有 85 分门槛与人工终审才进 ready；
          publications 不会自动产生。本页体检只读探测，不写任何业务表。
        </p>
      </section>
    </div>
  );
}
