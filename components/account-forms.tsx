"use client";

import { useActionState } from "react";
import {
  createAccountAction,
  createGroupAction,
  updateAccountAction,
  type ActionState,
} from "@/lib/actions/accounts";
import { PLATFORMS, PLATFORM_LABEL } from "@/lib/platforms";
import { NativeSelect } from "@/components/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

function Note({ state }: { state: ActionState }) {
  if (!state) return null;
  return (
    <p className={state.ok ? "text-sm text-[#1f6b4a]" : "text-sm text-destructive"}>{state.message}</p>
  );
}

export function GroupForm() {
  const [state, action, pending] = useActionState(createGroupAction, null);
  return (
    <form action={action} className="grid gap-3">
      <Note state={state} />
      <div className="grid gap-1.5">
        <Label htmlFor="group-name">账号组 / 内容品牌</Label>
        <Input id="group-name" name="name" placeholder="例如：阿塔来了" required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="group-category">类别</Label>
        <Input id="group-category" name="category" placeholder="内容品牌" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="group-description">说明</Label>
        <Textarea id="group-description" name="description" placeholder="这组账号共同的内容方向" />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "保存中…" : "新建账号组"}
      </Button>
    </form>
  );
}

export function AccountForm({ groups }: { groups: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(createAccountAction, null);
  return (
    <form action={action} className="grid gap-3">
      <Note state={state} />
      <div className="grid gap-1.5">
        <Label htmlFor="account-group">所属账号组</Label>
        <NativeSelect id="account-group" name="groupId" required defaultValue={groups[0]?.id ?? ""}>
          {groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="account-platform">平台</Label>
          <NativeSelect id="account-platform" name="platform" defaultValue="douyin">
            {PLATFORMS.map((platform) => (
              <option key={platform} value={platform}>
                {PLATFORM_LABEL[platform]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="account-name">展示名称</Label>
          <Input id="account-name" name="displayName" required placeholder="可以和别的平台重名" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="account-uid">平台账号 ID</Label>
          <Input id="account-uid" name="platformUid" placeholder="改名后仍用这个 ID 认账号" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="account-url">主页链接</Label>
          <Input id="account-url" name="profileUrl" placeholder="https://" />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="account-positioning">账号定位</Label>
        <Input id="account-positioning" name="positioning" placeholder="给谁看，解决什么问题" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="account-audience">目标受众</Label>
        <Input id="account-audience" name="audience" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="account-pillars">内容栏目</Label>
          <Input id="account-pillars" name="pillars" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="account-tone">文案风格</Label>
          <Input id="account-tone" name="tone" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="account-words">字数要求</Label>
          <Input id="account-words" name="wordCount" placeholder="180-260" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="account-score">质量门槛</Label>
          <Input id="account-score" name="scoreThreshold" type="number" defaultValue={85} />
        </div>
      </div>
      <Button type="submit" disabled={pending || groups.length === 0}>
        {pending ? "保存中…" : "新建平台账号"}
      </Button>
    </form>
  );
}

export function AccountSettingsForm({
  account,
}: {
  account: {
    id: string;
    displayName: string;
    platformUid: string | null;
    profileUrl: string | null;
    status: string;
    positioning: string;
    audience: string;
    pillars: string;
    tone: string;
    wordCount: string;
    scoreThreshold: number;
  };
}) {
  const [state, action, pending] = useActionState(updateAccountAction, null);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="id" value={account.id} />
      <Note state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="edit-name">展示名称</Label>
          <Input id="edit-name" name="displayName" defaultValue={account.displayName} required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="edit-status">状态</Label>
          <NativeSelect id="edit-status" name="status" defaultValue={account.status}>
            <option value="active">在营</option>
            <option value="paused">暂停</option>
            <option value="archived">归档</option>
          </NativeSelect>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="edit-uid">平台账号 ID</Label>
          <Input id="edit-uid" name="platformUid" defaultValue={account.platformUid ?? ""} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="edit-url">主页链接</Label>
          <Input id="edit-url" name="profileUrl" defaultValue={account.profileUrl ?? ""} />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="edit-positioning">账号定位</Label>
        <Input id="edit-positioning" name="positioning" defaultValue={account.positioning} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="edit-audience">目标受众</Label>
        <Input id="edit-audience" name="audience" defaultValue={account.audience} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="edit-pillars">内容栏目</Label>
          <Input id="edit-pillars" name="pillars" defaultValue={account.pillars} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="edit-tone">文案风格</Label>
          <Input id="edit-tone" name="tone" defaultValue={account.tone} />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="edit-words">字数要求</Label>
          <Input id="edit-words" name="wordCount" defaultValue={account.wordCount} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="edit-score">质量门槛</Label>
          <Input id="edit-score" name="scoreThreshold" type="number" defaultValue={account.scoreThreshold} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">改名不会改账号 ID，历史作品仍归这个账号。</p>
      <Button type="submit" disabled={pending}>
        {pending ? "保存中…" : "保存账号设置"}
      </Button>
    </form>
  );
}
