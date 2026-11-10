"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/actions/accounts";
import { saveReviewNoteAction } from "@/lib/actions/publications";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

export function ReviewNoteForm({
  publicationId,
  initialNote,
}: {
  publicationId: string;
  initialNote?: string | null;
}) {
  const [state, action, pending] = useActionState(saveReviewNoteAction, null as ActionState);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="publicationId" value={publicationId} />
      {state ? (
        <p className={state.ok ? "text-sm text-[#1f6b4a]" : "text-sm text-destructive"}>{state.message}</p>
      ) : null}
      <Label htmlFor="review-note">复盘笔记</Label>
      <textarea
        id="review-note"
        name="reviewNote"
        rows={6}
        defaultValue={initialNote ?? ""}
        placeholder="这条哪里做对了、哪段数据偏弱；下次选题、开头、节奏、角度怎么调。只记复盘结论，不改历史文案。"
        className="rounded-lg border border-border bg-background px-3 py-2 text-sm leading-6"
      />
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "保存中…" : "保存复盘笔记"}
      </Button>
    </form>
  );
}
