"use client";

import { useActionState } from "react";
import { registerPublicationAction } from "@/lib/actions/publications";
import type { ActionState } from "@/lib/actions/accounts";
import type { AccountOption } from "@/lib/accounts";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { NativeSelect } from "@/components/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function PublicationForm({ accounts }: { accounts: AccountOption[] }) {
  const [state, action, pending] = useActionState(registerPublicationAction, null as ActionState);
  const active = accounts.filter((account) => account.status !== "archived");
  return (
    <form action={action} className="grid gap-3">
      {state && !state.ok ? <p className="text-sm text-destructive">{state.message}</p> : null}
      <div className="grid gap-1.5">
        <Label htmlFor="pub-account">发布账号</Label>
        <NativeSelect id="pub-account" name="accountId" required defaultValue={active[0]?.id ?? ""}>
          {active.map((account) => (
            <option key={account.id} value={account.id}>
              {account.groupName} · {PLATFORM_LABEL[account.platform]} · {account.displayName}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="pub-title">标题</Label>
        <Input id="pub-title" name="title" required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="pub-body">文案</Label>
        <Textarea id="pub-body" name="body" placeholder="登记当时发出的正文，作为这个内容的第一版" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="pub-type">内容类型</Label>
          <Input id="pub-type" name="contentType" defaultValue="口播" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="pub-time">发布时间（北京时间）</Label>
          <Input id="pub-time" name="publishedAt" type="datetime-local" required />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="pub-url">作品链接</Label>
          <Input id="pub-url" name="postUrl" placeholder="https://" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="pub-post-id">平台作品 ID</Label>
          <Input id="pub-post-id" name="platformPostId" />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        这是手工登记已经发出的作品，不会自动发布到平台。同一账号下相同作品 ID 不会重复写入。
      </p>
      <Button type="submit" disabled={pending || active.length === 0}>
        {pending ? "写入中…" : "登记到该账号"}
      </Button>
    </form>
  );
}
