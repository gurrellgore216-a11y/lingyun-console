import Link from "next/link";
import { listAccountOptions } from "@/lib/accounts";
import {
  FEISHU_LEVEL_LABEL,
  PERMISSION_STEPS,
  RECOMMENDED_SCOPES,
  type FeishuCheck,
  type FeishuLevel,
} from "@/lib/feishu/diagnostics";
import { REGISTERED_BASES, isRegisteredBase } from "@/lib/feishu/known-bases";
import {
  getFeishuStatus,
  loadBaseTables,
  runFeishuDiagnostics,
} from "@/lib/feishu/settings";
import { formatShanghai } from "@/lib/dates";
import { importFeishuTableAction, saveFeishuAction } from "@/lib/actions/feishu";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function StateBadge({ state }: { state: FeishuCheck["state"] }) {
  const style =
    state === "pass"
      ? "bg-[#e5f2ea] text-[#1f6b4a]"
      : state === "fail"
        ? "bg-[#f6e2d6] text-[#8c3018]"
        : "bg-secondary text-muted-foreground";
  const text = state === "pass" ? "通过" : state === "fail" ? "未通过" : "未检测";
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${style}`}>{text}</span>;
}

const LEVEL_TITLE: Record<FeishuLevel, string> = {
  unconfigured: "连接飞书",
  invalid_credentials: "飞书凭证无效",
  scope_missing: "云空间权限没打通（列不出 Base）",
  table_scope_missing: "能看到 Base，但读表还差一组权限",
  record_scope_missing: "能读表，但读记录还差一组权限",
  no_bases: "权限有效，但还没看到多维表格",
  no_tables: "能看到 Base，但里面没有数据表",
  connected: "飞书已打通（只读）",
  error: "飞书连接异常",
};

export default async function FeishuPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const error = one(params.error);
  const checked = one(params.checked) === "1" || one(params.ok) === "1";
  const deep = one(params.diag) === "1";
  const baseToken = one(params.base);
  const tableId = one(params.table);

  const [status, diagnostics] = await Promise.all([
    getFeishuStatus(),
    runFeishuDiagnostics({ deep, appToken: baseToken || undefined }),
  ]);
  const level = diagnostics.level;
  const connected = level === "connected";

  let tables: { tableId: string; name: string }[] = [];
  let tablesError = "";
  if (status.configured && baseToken) {
    try {
      tables = await loadBaseTables(baseToken);
    } catch (reason) {
      tablesError = reason instanceof Error ? reason.message : "读取数据表失败";
    }
  }
  const accounts = await listAccountOptions();

  return (
    <div className="grid gap-4">
      <PageHeader
        eyebrow="飞书"
        title={LEVEL_TITLE[level]}
        description="保存企业自建应用的 App ID / App Secret，逐关体检连接状态。打通后只读列出该应用看得到的多维表格，手动选表导入。不写飞书、不双向同步、不自动发布。"
      />

      {error ? <p className="rounded-lg bg-[#f6e2d6] px-3 py-2 text-sm text-[#8c3018]">{error}</p> : null}
      {checked && !error ? (
        <p className="rounded-lg bg-secondary px-3 py-2 text-sm text-muted-foreground">
          已按实时结果重新体检：{FEISHU_LEVEL_LABEL[level]}。连接状态不再由 URL 上的「ok」决定。
        </p>
      ) : null}
      {!error && !checked ? (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${
            connected ? "bg-[#e5f2ea] text-[#1f6b4a]" : "bg-[#f6e2d6] text-[#8c3018]"
          }`}
        >
          {connected
            ? `实时体检通过：能看到 ${diagnostics.bases.length} 个 Base（含已登记的业务库）、当前 Base ${diagnostics.tableCount ?? 0} 张数据表。L4 导入仍由你手动点按钮触发。`
            : `实时体检结果：${FEISHU_LEVEL_LABEL[level]}。${diagnostics.bases.length > 0 ? `已能看到 ${diagnostics.bases.length} 个 Base，但还读不了表。` : ""}凭证有效 ≠ 能列 Base ≠ 能读表，下面按关修。`}
        </p>
      ) : null}

      {/* 打通标准：五关，状态来自实时体检，不读数据库里的旧 connected */}
      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-medium">连接体检 · 打通标准</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              L0 凭证 → L1 应用身份（token）→ L2 云空间权限（能列 Base）→ L3 多维表格权限 + 资源授权（能列数据表）→ L4 记录可读。飞书把权限分成两组，能列 Base 不等于能读表。
            </p>
          </div>
          <Link
            href={deep ? "/feishu" : "/feishu?diag=1"}
            className="inline-flex h-8 shrink-0 items-center rounded-lg border border-border bg-background px-2.5 text-sm hover:bg-muted"
          >
            {deep ? "收起完整体检" : "运行完整体检（实测读记录）"}
          </Link>
        </div>
        <ol className="grid gap-2">
          {diagnostics.checks.map((check) => (
            <li
              key={check.id}
              className={`flex flex-wrap items-start gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-sm ${
                check.state === "fail" ? "bg-[#f6e2d6]/50" : "bg-secondary/50"
              }`}
            >
              <span className="w-40 shrink-0 font-medium">{check.label}</span>
              <StateBadge state={check.state} />
              <div className="min-w-60 flex-1">
                <p className="text-xs text-muted-foreground">标准：{check.criteria}</p>
                <p className="mt-0.5">{check.detail}</p>
                {check.state === "fail" && check.fix ? (
                  <p className="mt-0.5 text-xs text-[#8c3018]">怎么修：{check.fix}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-muted-foreground">
          体检时间 {formatShanghai(new Date(diagnostics.checkedAt))} · 结论以本次实测为准；上次测试写进库的结论是「{FEISHU_LEVEL_LABEL[status.level]}」
          {diagnostics.probedBase ? ` · 本次探测的 Base：${diagnostics.probedBase}` : ""}。
        </p>
      </section>

      {/* 权限修复清单：只在没打通时出现 */}
      {!connected ? (
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">
            {level === "table_scope_missing"
              ? "还差一组：多维表格读权限"
              : level === "record_scope_missing"
                ? "还差一组：记录读取权限"
                : "怎么打通（飞书开放平台侧要做的四步）"}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {diagnostics.bases.length > 0
              ? `云空间权限已生效，现在能看到 ${diagnostics.bases.length} 个 Base；卡住的是下一组权限。飞书按接口分组授权，开通「文件」权限不会自动带上「多维表格」权限。`
              : "这是应用侧配置，不是本工作台的代码 bug。工作台只能报出缺什么、并给出入口；勾选权限的人是你或企业管理员。"}
          </p>
          {level === "table_scope_missing" || level === "record_scope_missing" ? (
            <p className="mt-2 rounded-lg bg-[#e5f2ea] px-3 py-2 text-sm text-[#1f6b4a]">
              下一步只做三件事：① 按下面的权限码开通只读权限 → ② 创建版本并发布、等管理员审批 → ③ 回本页点「重新测试连接」。已开通过的云空间权限不用重开。
            </p>
          ) : null}
          {diagnostics.missingScopes.length > 0 ? (
            <div className="mt-3 rounded-lg bg-[#f6e2d6]/60 px-3 py-2 text-sm">
              <p className="font-medium text-[#8c3018]">飞书这次点名缺的权限码（任选其一开通即可）</p>
              <p className="mt-1 break-all font-mono text-xs">{diagnostics.missingScopes.join(" · ")}</p>
            </div>
          ) : null}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 pr-3 font-normal">权限码（只读）</th>
                  <th className="py-1 pr-3 font-normal">中文名</th>
                  <th className="py-1 pr-3 font-normal">用途</th>
                  <th className="py-1 font-normal">建议</th>
                </tr>
              </thead>
              <tbody>
                {RECOMMENDED_SCOPES.map((scope) => (
                  <tr key={scope.id} className="border-t border-border/60">
                    <td className="py-1.5 pr-3 font-mono text-xs">{scope.id}</td>
                    <td className="py-1.5 pr-3">{scope.name}</td>
                    <td className="py-1.5 pr-3 text-xs text-muted-foreground">{scope.why}</td>
                    <td className="py-1.5 text-xs">{scope.required ? "必需" : "按需"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ol className="mt-3 grid gap-1.5 text-sm">
            {PERMISSION_STEPS.map((step, index) => (
              <li key={step} className="flex gap-2">
                <span className="shrink-0 text-muted-foreground">{index + 1}.</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          {diagnostics.applyUrl ? (
            <p className="mt-3 text-sm">
              <a
                href={diagnostics.applyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-4"
              >
                打开飞书开放平台申请缺失权限（新窗口）
              </a>
              {diagnostics.appId ? <span className="ml-2 text-xs text-muted-foreground">App ID：{diagnostics.appId}</span> : null}
            </p>
          ) : null}
          {diagnostics.rawError ? (
            <details className="mt-3 text-xs text-muted-foreground">
              <summary className="cursor-pointer">展开飞书返回的原始报错</summary>
              <pre className="mt-2 whitespace-pre-wrap break-all rounded-lg bg-secondary p-2">{diagnostics.rawError}</pre>
            </details>
          ) : null}
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-medium">凭证</h2>
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                connected ? "bg-[#1f6b4a] text-white" : "bg-[#f6e2d6] text-[#8c3018]"
              }`}
            >
              {FEISHU_LEVEL_LABEL[level]}
            </span>
          </div>
          <form action={saveFeishuAction} className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="feishu-app-id">App ID</Label>
              <Input id="feishu-app-id" name="appId" defaultValue={status.appId ?? ""} placeholder="cli_..." required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="feishu-app-secret">App Secret</Label>
              <Input
                id="feishu-app-secret"
                name="appSecret"
                type="password"
                placeholder={status.configured ? "已保存，留空则不修改" : "必填"}
                autoComplete="off"
              />
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              用 tenant_access_token（应用身份），不需要个人 OAuth，只需开通只读权限。权限是否已生效看后台顶部状态条：已发布的正式应用显示「当前修改均已发布」就是即时生效，不用再创建版本；只有体检仍报 99991672 时，才去「应用发布 → 版本管理与发布」创建版本并等管理员审批。Secret 加密存本机数据库，页面不回显原文。
            </p>
            {status.lastCheckedAt ? (
              <p className="text-xs text-muted-foreground">上次测试 {formatShanghai(new Date(status.lastCheckedAt))}</p>
            ) : null}
            {status.lastError && !error ? <p className="text-sm text-destructive">{status.lastError}</p> : null}
            <Button type="submit">{status.configured ? "重新测试连接" : "保存并测试连接"}</Button>
          </form>
        </section>

        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">可读的多维表格</h2>
          {!status.configured ? (
            <p className="mt-3 text-sm text-muted-foreground">还没有凭证。填好左侧之后才能列出 Base。</p>
          ) : diagnostics.bases.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              当前还不能列出 Base：{FEISHU_LEVEL_LABEL[level]}。按上面的「怎么打通」处理后重新测试，这里会自动出现表格。
            </p>
          ) : (
            <>
              {!connected ? (
                <p className="mt-3 rounded-lg bg-[#f6e2d6]/60 px-3 py-2 text-sm text-[#8c3018]">
                  已能看到 {diagnostics.bases.length} 个 Base，但{FEISHU_LEVEL_LABEL[level]}；数据表清单要等 L3 通过才会出现。
                </p>
              ) : null}
              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                云空间目录只列「我的空间」里的文件，共享 / 被邀请的 Base 常常列不到。已登记的业务库已置顶：
                {REGISTERED_BASES.map((base) => ` ${base.name}（${base.note}）`).join("；")}。
              </p>
              <form action="/feishu" className="mt-3 flex flex-wrap items-center gap-2">
                <Input name="base" placeholder="粘贴 Base app_token 直接打开" className="min-w-[220px] flex-1 text-xs" />
                {deep ? <input type="hidden" name="diag" value="1" /> : null}
                <Button type="submit" variant="outline" size="sm">
                  打开
                </Button>
              </form>
              <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto text-sm">
                {diagnostics.bases.map((base) => (
                  <li key={base.appToken}>
                    <Link
                      href={`/feishu?base=${encodeURIComponent(base.appToken)}${deep ? "&diag=1" : ""}`}
                      className={base.appToken === baseToken ? "font-medium text-primary" : "hover:underline"}
                    >
                      {base.name}
                    </Link>
                    {isRegisteredBase(base.appToken) ? (
                      <span className="ml-2 rounded bg-[#e5f2ea] px-1.5 py-0.5 text-xs text-[#1f6b4a]">常用业务库</span>
                    ) : null}
                    <p className="text-xs text-muted-foreground">{base.appToken}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
          {tablesError ? <p className="mt-3 text-sm text-destructive">{tablesError}</p> : null}
          {tables.length > 0 ? (
            <form action={importFeishuTableAction} className="mt-4 grid gap-3 border-t border-border pt-4">
              <input type="hidden" name="appToken" value={baseToken} />
              <div className="grid gap-1.5">
                <Label htmlFor="feishu-table">数据表</Label>
                <NativeSelect id="feishu-table" name="tableId" defaultValue={tableId || tables[0]?.tableId} required>
                  {tables.map((table) => (
                    <option key={table.tableId} value={table.tableId}>
                      {table.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="feishu-account">导入到账号</Label>
                <NativeSelect id="feishu-account" name="accountId" required defaultValue="">
                  <option value="" disabled>
                    请选择账号
                  </option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.groupName} · {PLATFORM_LABEL[account.platform]} · {account.displayName}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <Button type="submit">导入到该账号</Button>
              <p className="text-xs text-muted-foreground">
                表名由服务端按所选表反查，批次名不会再串到别的表。单表最多读 2000 行，超出会提示截断。整张表会归到你选的这一个账号；表内若含多个账号（如「07_对标作品」），归属不会自动拆分。
              </p>
            </form>
          ) : null}
        </section>
      </div>

      {/* 打通的形式与边界 */}
      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-medium">打通之后能拿到什么 · 形式与边界</h2>
        <div className="mt-3 grid gap-4 text-sm md:grid-cols-2">
          <div>
            <p className="font-medium">能提取（只读、按需、手动触发）</p>
            <ul className="mt-1.5 grid gap-1 text-muted-foreground">
              <li>· 应用被授权的 Base 清单与 app_token</li>
              <li>· 选中 Base 里的数据表清单与 table_id</li>
              <li>· 表的字段名、字段类型，以及最多 2000 行记录</li>
              <li>· 文本 / 数字 / 日期 / 链接 / 人员等字段拍平成文本，日期按北京时间</li>
              <li>· 转成 CSV 生成一个导入批次：来源标记「飞书」，可查行级成功 / 失败 / 重复</li>
            </ul>
          </div>
          <div>
            <p className="font-medium">不能做（当前边界）</p>
            <ul className="mt-1.5 grid gap-1 text-muted-foreground">
              <li>· 不写回飞书、不删改记录、不双向同步，也不实时监听变更</li>
              <li>· 不读聊天、日历、邮件、文档正文；应用身份只能读被授权的资源</li>
              <li>· 不读附件文件本体、不做公式 / 视图 / 仪表盘还原</li>
              <li>· 不自动评分、不自动派单、不自动发布</li>
              <li>· 不做增量识别：每次导入是一次全量快照，靠既有去重规则防重复</li>
            </ul>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          形式：单向、只读、手动触发的一次性快照导入（飞书多维表格 → 本机 PostgreSQL）。「打通」的判定是 L0–L3 实测全绿（能列 Base、能列数据表），L4 由「运行完整体检」或一次真实导入确认；真正交付物是「导入到该账号」生成的那个批次，不是页面上的绿色角标。
        </p>
      </section>
    </div>
  );
}
