"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ nextPath }: { nextPath: string }) {
  const [state, action, pending] = useActionState(loginAction, null as LoginState);
  return (
    <form action={action} className="mt-6 grid gap-3">
      <input type="hidden" name="next" value={nextPath} />
      {state ? <p className="text-sm text-destructive">{state.message}</p> : null}
      <div className="grid gap-1.5">
        <Label htmlFor="username">账号</Label>
        <Input id="username" name="username" autoComplete="username" required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="password">密码</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "登录中…" : "进入总控台"}
      </Button>
    </form>
  );
}
