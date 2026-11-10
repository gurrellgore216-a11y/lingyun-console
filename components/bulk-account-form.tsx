"use client";

import { useActionState } from "react";
import { bulkImportAccountsAction, type ActionState } from "@/lib/actions/accounts";
import { Button } from "@/components/ui/button";

function Result({ state }: { state: ActionState }) {
  if (!state) return null;
  return (
    <p className={state.ok ? "text-sm text-[#1f6b4a]" : "text-sm text-destructive"}>{state.message}</p>
  );
}

export function BulkAccountForm() {
  const [state, action, pending] = useActionState(bulkImportAccountsAction, null);
  return (
    <form action={action} className="grid gap-2">
      <Result state={state} />
      <p className="text-xs leading-5 text-muted-foreground">
        每行一个账号，列顺序：账号组，平台，展示名称，平台账号 ID，主页链接（后两列可留空）。平台可写 抖音 / 视频号 /
        小红书。同平台同 ID 已存在会自动跳过，不覆盖。
      </p>
      <textarea
        name="rows"
        required
        rows={7}
        placeholder={"狠人思维库,抖音,狠人思维库,53225477550,https://www.douyin.com/user/53225477550\n阿塔来了,视频号,阿塔来了,,https://channels.weixin.qq.com/..."}
        className="rounded-lg border border-border bg-background px-3 py-2 text-sm leading-6"
      />
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "建档中…" : "批量建档"}
      </Button>
    </form>
  );
}
