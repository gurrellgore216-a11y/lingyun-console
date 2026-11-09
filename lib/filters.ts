import { defaultRange, isYmd } from "@/lib/dates";

export type ListFilters = {
  accountId?: string;
  from: string;
  to: string;
  q?: string;
  platform?: string;
  page: number;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function one(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function resolveFilters(
  searchParams: Record<string, string | string[] | undefined>,
): ListFilters {
  const defaults = defaultRange();
  const account = one(searchParams.account)?.trim();
  const from = one(searchParams.from)?.trim();
  const to = one(searchParams.to)?.trim();
  const q = one(searchParams.q)?.trim();
  const platform = one(searchParams.platform)?.trim();
  const pageRaw = Number(one(searchParams.page) ?? "1");
  let fromYmd = from && isYmd(from) ? from : defaults.from;
  let toYmd = to && isYmd(to) ? to : defaults.to;
  if (fromYmd > toYmd) {
    const swap = fromYmd;
    fromYmd = toYmd;
    toYmd = swap;
  }
  return {
    accountId: account && UUID_RE.test(account) ? account : undefined,
    from: fromYmd,
    to: toYmd,
    q: q ? q.slice(0, 80) : undefined,
    platform: platform || undefined,
    page: Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1,
  };
}

export function filterQuery(
  filters: Pick<ListFilters, "accountId" | "from" | "to" | "q" | "platform" | "page">,
  overrides: Partial<ListFilters> = {},
): string {
  const merged = { ...filters, ...overrides };
  const params = new URLSearchParams();
  if (merged.accountId) params.set("account", merged.accountId);
  if (merged.from) params.set("from", merged.from);
  if (merged.to) params.set("to", merged.to);
  if (merged.q) params.set("q", merged.q);
  if (merged.platform) params.set("platform", merged.platform);
  if (merged.page && merged.page > 1) params.set("page", String(merged.page));
  const text = params.toString();
  return text ? `?${text}` : "";
}
