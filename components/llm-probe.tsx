import { Button } from "@/components/ui/button";
import type { ProbeReport, ProbeResult, ProviderId, PublicProviderView } from "@/lib/llm/types";

/**
 * 服务端渲染的体检面板。按钮是原生 GET 表单，不依赖客户端 hydration：
 * 本机 dev 实例出现 HMR WebSocket 握手失败时，客户端组件点击会失效，而这里仍能真实跑完体检。
 */
const STATE_STYLE: Record<ProbeResult["state"], string> = {
  ok: "bg-[#e5f2ea] text-[#1f6b4a]",
  error: "bg-[#f6e2d6] text-[#8c3018]",
  not_configured: "bg-secondary text-muted-foreground",
};

const STATE_TEXT: Record<ProbeResult["state"], string> = {
  ok: "连通",
  error: "失败",
  not_configured: "未配置",
};

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false });
}

export function LlmProbePanel({
  activeId,
  providers,
  report,
}: {
  activeId: ProviderId;
  providers: PublicProviderView[];
  report: ProbeReport | null;
}) {
  const okCount = report?.results.filter((item) => item.state === "ok").length ?? 0;

  return (
    <div className="space-y-4">
      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-medium">连通性体检</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              每个通道真实发一句「只回复两个字：可用」，记录延迟、模型回复与 token。只读探测，不写业务表、不产生内容。
            </p>
          </div>
          <form method="get" action="/settings/llm">
            <input type="hidden" name="probe" value="1" />
            <Button type="submit" size="sm">
              {report ? "重新体检" : "运行连通性体检"}
            </Button>
          </form>
        </div>
        {report ? (
          <p className="mt-3 text-xs text-muted-foreground">
            体检时间 {formatTime(report.checkedAt)} · {okCount}/{report.results.length} 个通道连通 · 总耗时{" "}
            {(report.durationMs / 1000).toFixed(1)}s · 刷新本页会重新实测一次
          </p>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">
            还没跑过体检。配置状态来自 .env，不代表模型真能调通；点上面的按钮由服务端真实调用后刷新显示结果。
          </p>
        )}
      </section>

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-medium">通道配置</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="pb-2 pr-3 font-medium">通道</th>
                <th className="pb-2 pr-3 font-medium">模型</th>
                <th className="pb-2 pr-3 font-medium">密钥</th>
                <th className="pb-2 pr-3 font-medium">分工</th>
                <th className="pb-2 whitespace-nowrap font-medium">状态</th>
              </tr>
            </thead>
            <tbody>
              {providers.map((provider) => {
                const result = report?.results.find((item) => item.id === provider.id);
                return (
                  <tr key={provider.id} className="border-t border-foreground/10 align-top">
                    <td className="py-2 pr-3">
                      <span className="font-medium">{provider.label}</span>
                      {provider.active ? (
                        <span className="ml-2 rounded-full bg-[#e5f2ea] px-2 py-0.5 text-xs text-[#1f6b4a]">主通道</span>
                      ) : null}
                      <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">{provider.endpoint}</p>
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs">{provider.model}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{provider.maskedKey}</td>
                    <td className="py-2 pr-3 text-xs text-muted-foreground">{provider.role}</td>
                    <td className="py-2 whitespace-nowrap">
                      {result ? (
                        <span className={`rounded-full px-2 py-0.5 text-xs ${STATE_STYLE[result.state]}`}>
                          {STATE_TEXT[result.state]}
                        </span>
                      ) : (
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground">
                          {provider.configured ? "已配置·未实测" : "未配置"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          当前主通道 <span className="font-mono">{activeId}</span>。密钥只存本机 .env，不进数据库、不回显原文；改完要重启 npm run dev。
        </p>
      </section>

      {report ? (
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">实测结果</h2>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {report.results.map((result) => (
              <div key={result.id} className="rounded-lg bg-background p-3 ring-1 ring-foreground/10">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{result.label}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${STATE_STYLE[result.state]}`}>
                    {STATE_TEXT[result.state]}
                  </span>
                  {result.latencyMs !== null ? (
                    <span className="text-xs text-muted-foreground">{(result.latencyMs / 1000).toFixed(2)}s</span>
                  ) : null}
                </div>
                {result.state === "ok" ? (
                  <>
                    <p className="mt-2 text-sm">
                      样例回复：<span className="font-medium">{result.preview}</span>
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {result.usage
                        ? `token ${result.usage.promptTokens} 入 / ${result.usage.completionTokens} 出 · 模型 ${result.model}`
                        : `模型 ${result.model}`}
                      {result.reasoning ? " · 该模型另返回了思考内容（未混入正文）" : ""}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-2 text-sm">{result.message}</p>
                    {result.hint ? <p className="mt-1 text-xs text-muted-foreground">下一步：{result.hint}</p> : null}
                  </>
                )}
                <p className="mt-2 text-[11px] text-muted-foreground">{result.note}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
