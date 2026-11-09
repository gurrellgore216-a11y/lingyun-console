const DROP_PARAMS = new Set([
  "from",
  "share_from",
  "is_copy_url",
  "sec_uid",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
]);

export function normalizePostUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return trimmed.replace(/\s+/g, "");
  }
  url.hash = "";
  url.hostname = url.hostname.toLowerCase();
  for (const key of [...url.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (DROP_PARAMS.has(lower) || lower.startsWith("utm_")) {
      url.searchParams.delete(key);
    }
  }
  let text = url.toString();
  if (text.endsWith("/")) text = text.slice(0, -1);
  return text;
}

export function buildDedupeKey(input: {
  accountId: string;
  platformPostId: string | null;
  normalizedUrl: string | null;
  title: string;
  publishedDay: string;
}): string {
  if (input.platformPostId) {
    return `post:${input.accountId}:${input.platformPostId.trim()}`;
  }
  if (input.normalizedUrl) {
    return `url:${input.accountId}:${input.normalizedUrl}`;
  }
  const title = input.title.trim().replace(/\s+/g, " ").toLowerCase();
  return `fallback:${input.accountId}:${input.publishedDay}:${title}`;
}
