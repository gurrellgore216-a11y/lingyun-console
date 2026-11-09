"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { defaultRange } from "@/lib/dates";
import type { AccountOption } from "@/lib/accounts";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { NativeSelect } from "@/components/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function FilterBar({ accounts }: { accounts: AccountOption[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const defaults = defaultRange();
  const from = sp.get("from") || defaults.from;
  const to = sp.get("to") || defaults.to;
  const accountRoute = pathname.match(/^\/accounts\/([0-9a-f-]{36})$/i);
  const account = accountRoute?.[1] ?? sp.get("account") ?? "";
  const q = sp.get("q") ?? "";

  function navigate(next: { account?: string; from?: string; to?: string; q?: string; search?: boolean }) {
    const params = new URLSearchParams();
    const accountId = next.account ?? account;
    const fromValue = next.from ?? from;
    const toValue = next.to ?? to;
    const query = next.q ?? q;
    params.set("from", fromValue);
    params.set("to", toValue);
    if (query) params.set("q", query);
    if (next.search) {
      if (accountId) params.set("account", accountId);
      router.push(`/publications?${params.toString()}`);
      return;
    }
    if (accountRoute) {
      const target = accountId ? `/accounts/${accountId}` : "/accounts";
      router.push(`${target}?${params.toString()}`);
      return;
    }
    if (accountId) params.set("account", accountId);
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <form
      className="flex flex-col gap-2 border-t border-border px-4 py-3 md:flex-row md:items-center md:px-8"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        navigate({
          account: String(data.get("account") ?? ""),
          from: String(data.get("from") ?? ""),
          to: String(data.get("to") ?? ""),
          q: String(data.get("q") ?? ""),
          search: true,
        });
      }}
    >
      <label className="min-w-0 flex-1 text-xs text-muted-foreground">
        账号
        <NativeSelect
          name="account"
          value={account}
          className="mt-1"
          onChange={(event) => navigate({ account: event.target.value })}
        >
          <option value="">全部账号</option>
          {accounts.map((item) => (
            <option key={item.id} value={item.id}>
              {item.groupName} · {PLATFORM_LABEL[item.platform]} · {item.displayName}
              {item.platformUid ? ` · ${item.platformUid}` : ""}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="text-xs text-muted-foreground">
        发布开始
        <Input
          className="mt-1 bg-card"
          type="date"
          name="from"
          value={from}
          onChange={(event) => navigate({ from: event.target.value })}
        />
      </label>
      <label className="text-xs text-muted-foreground">
        发布结束
        <Input
          className="mt-1 bg-card"
          type="date"
          name="to"
          value={to}
          onChange={(event) => navigate({ to: event.target.value })}
        />
      </label>
      <label className="min-w-0 flex-1 text-xs text-muted-foreground">
        搜索作品
        <Input key={q} className="mt-1 bg-card" name="q" defaultValue={q} placeholder="标题、账号、作品 ID" />
      </label>
      <Button type="submit" className="md:mt-5">
        搜索
      </Button>
    </form>
  );
}
