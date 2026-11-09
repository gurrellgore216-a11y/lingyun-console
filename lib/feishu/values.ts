import { formatShanghai } from "@/lib/dates";

/** 把飞书字段值收成导入用的纯文本。日期按北京时间写出。 */
export function feishuValueToText(value: unknown, uiType?: string): string {
  if (value == null) return "";
  const type = (uiType ?? "").toLowerCase();
  if (type.includes("date") || type === "createdtime" || type === "modifiedtime") {
    return formatFeishuDate(value);
  }
  return flatten(value);
}

function formatFeishuDate(value: unknown): string {
  const raw = typeof value === "number" ? value : typeof value === "string" && /^\d+$/.test(value) ? Number(value) : null;
  if (raw == null) return flatten(value);
  const ms = raw > 1e11 ? raw : raw > 1e9 ? raw * 1000 : null;
  if (ms == null) return flatten(value);
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "";
  return formatShanghai(date);
}

function flatten(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => flatten(item)).filter(Boolean).join(" ");
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.link === "string" && record.link) return record.link;
    if (typeof record.text === "string" && record.text) return record.text;
    if (typeof record.name === "string" && record.name) return record.name;
    if (typeof record.value === "string" || typeof record.value === "number") return String(record.value);
    if (Array.isArray(record.users)) return flatten(record.users);
  }
  return "";
}
