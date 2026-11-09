"use client";

import { Button } from "@/components/ui/button";

export default function ConsoleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="rounded-xl bg-card px-5 py-8 ring-1 ring-foreground/10">
      <h1 className="font-heading text-xl">这一页没有加载出来</h1>
      <p className="mt-2 max-w-xl text-sm text-muted-foreground">
        {error.message || "请重试。如果是数据库没启动，先确认 Postgres 正在运行。"}
      </p>
      <Button type="button" className="mt-4" onClick={reset}>
        重试
      </Button>
    </div>
  );
}
