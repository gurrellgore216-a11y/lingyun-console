"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/actions/accounts";
import { addMetricAction } from "@/lib/actions/publications";
import { shanghaiToday } from "@/lib/dates";
import { METRIC_FIELDS, METRIC_LABEL } from "@/lib/metrics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function MetricForm({ publicationId }: { publicationId: string }) {
  const [state, action, pending] = useActionState(addMetricAction, null as ActionState);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="publicationId" value={publicationId} />
      {state ? (
        <p className={state.ok ? "text-sm text-[#1f6b4a]" : "text-sm text-destructive"}>{state.message}</p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="metric-date">统计日期</Label>
          <Input id="metric-date" name="metricDate" type="date" required defaultValue={shanghaiToday()} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="metric-source">数据来源</Label>
          <Input id="metric-source" name="metricSource" defaultValue="人工补录" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {METRIC_FIELDS.map((field) => (
          <div key={field} className="grid gap-1.5">
            <Label htmlFor={`metric-${field}`}>{METRIC_LABEL[field]}</Label>
            <Input id={`metric-${field}`} name={field} inputMode="decimal" placeholder="留空 = 未提供" />
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        每次保存都新增一条快照。空着的指标记为未提供，不会写成 0。填 0 才会记成 0。
      </p>
      <Button type="submit" disabled={pending}>
        {pending ? "追加中…" : "追加快照"}
      </Button>
    </form>
  );
}
