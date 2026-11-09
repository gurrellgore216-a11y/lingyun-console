import Link from "next/link";
import { listAccountOptions } from "@/lib/accounts";
import { FeishuError } from "@/lib/feishu/client";
import { getFeishuStatus, loadBaseTables, loadVisibleBases } from "@/lib/feishu/settings";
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

export default async function FeishuPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const error = one(params.error);
  const ok = one(params.ok) === "1";
  const baseToken = one(params.base);
  const tableId = one(params.table);
  const status = await getFeishuStatus();
  const accounts = await listAccountOptions();
  let bases: { appToken: string; name: string }[] = [];
  let tables: { tableId: string; name: string }[] = [];
  let listError = "";
  if (status.connected || status.configured) {
    try {
      bases = await loadVisibleBases();
    } catch (reason) {
      listError = reason instanceof FeishuError || reason instanceof Error ? reason.message : "读取多维表格失败";
    }
  }
  if (baseToken && !listError) {
    try {
      tables = await loadBaseTables(baseToken);
    } catch (reason) {
      listError = reason instanceof FeishuError || reason instanceof Error ? reason.message : "读取数据表失败";
    }
  }
  const connected = status.connected && !listError;

  return (
    <div>
      <PageHeader
        eyebrow="飞书"
        title={status.connected ? "已连接" : "连接飞书"}
        description="保存开放平台的 App ID 和 App Secret，测试能否拿到访问令牌，并只读列出该应用看得到的多维表格。不会删除或覆盖飞书里的表。"
      />
      {error ? <p className="mb-4 rounded-lg bg-[#f6e2d6] px-3 py-2 text-sm text-[#8c3018]">{error}</p> : null}
      {ok ? <p className="mb-4 rounded-lg bg-[#e5f2ea] px-3 py-2 text-sm text-[#1f6b4a]">连接成功。下面是当前应用能读到的多维表格。</p> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-medium">凭证</h2>
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                status.connected ? "bg-[#1f6b4a] text-white" : "bg-secondary text-muted-foreground"
              }`}
            >
              {status.connected ? "已连接" : status.status === "error" ? "连接失败" : "未连接"}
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
              在飞书开放平台创建企业自建应用，开通「查看、评论和管理多维表格」以及云空间只读权限，并把应用加为要读的 Base 的协作者。Secret 加密后存在本机数据库，页面不再显示原文。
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
            <p className="mt-3 text-sm text-muted-foreground">还没有凭证。填好左侧之后才能列出 Base。没有凭证时不会显示已连接。</p>
          ) : listError ? (
            <p className="mt-3 text-sm text-destructive">{listError}</p>
          ) : bases.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {connected || status.connected
                ? "令牌有效，但当前没有读到多维表格。把应用加为 Base 协作者后再打开这一页。"
                : "先测试连接。"}
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {bases.map((base) => (
                <li key={base.appToken}>
                  <Link
                    href={`/feishu?base=${encodeURIComponent(base.appToken)}`}
                    className={base.appToken === baseToken ? "font-medium text-primary" : "hover:underline"}
                  >
                    {base.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">{base.appToken}</p>
                </li>
              ))}
            </ul>
          )}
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
                <input type="hidden" name="tableName" value={tables.find((table) => table.tableId === (tableId || tables[0]?.tableId))?.name ?? tables[0]?.name ?? ""} />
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
            </form>
          ) : null}
        </section>
      </div>
    </div>
  );
}
