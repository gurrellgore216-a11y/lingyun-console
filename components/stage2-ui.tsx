import { CONTENT_STATUS_LABEL } from "@/lib/platforms";

export function Notice({ ok, error }: { ok?: string; error?: string }) {
  return (
    <>
      {error ? (
        <p className="mb-4 rounded-lg bg-[#f6e2d6] px-3 py-2 text-sm text-[#8c3018]">{error}</p>
      ) : null}
      {ok ? (
        <p className="mb-4 rounded-lg bg-[#e5f2ea] px-3 py-2 text-sm text-[#1f6b4a]">{ok}</p>
      ) : null}
    </>
  );
}

const TONE: Record<string, string> = {
  inbox: "bg-[#f6e2d6] text-[#8c3018]",
  draft: "bg-secondary text-muted-foreground",
  pending_review: "bg-[#fdf0d5] text-[#8a5a10]",
  ready: "bg-[#e5f2ea] text-[#1f6b4a]",
  rejected: "bg-[#f6e2d6] text-[#8c3018]",
  published: "bg-[#e5f2ea] text-[#1f6b4a]",
  archived: "bg-secondary text-muted-foreground",
};

export function StateBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs ${TONE[status] ?? "bg-secondary text-muted-foreground"}`}>
      {CONTENT_STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}
