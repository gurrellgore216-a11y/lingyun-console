export const SHANGHAI = "Asia/Shanghai";

export function shanghaiYmd(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SHANGHAI,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatShanghai(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SHANGHAI,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

export function shanghaiToday(): string {
  return shanghaiYmd(new Date());
}

export function shanghaiDayStart(ymd: string): Date {
  return new Date(`${ymd}T00:00:00+08:00`);
}

export function shanghaiDayEndExclusive(ymd: string): Date {
  return new Date(shanghaiDayStart(ymd).getTime() + 86_400_000);
}

export function shanghaiEndOfDay(ymd: string): Date {
  return new Date(`${ymd}T23:59:59+08:00`);
}

export function addDays(ymd: string, days: number): string {
  return shanghaiYmd(new Date(shanghaiDayStart(ymd).getTime() + days * 86_400_000));
}

export function defaultRange(): { from: string; to: string } {
  const to = shanghaiToday();
  return { from: addDays(to, -29), to };
}

export function rangeFromYmd(from: string, to: string): { gte: Date; lt: Date } {
  return { gte: shanghaiDayStart(from), lt: shanghaiDayEndExclusive(to) };
}

const DATE_RE =
  /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?(Z|[+-]\d{2}:?\d{2})?$/;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function excelSerialToShanghai(serial: number): Date | null {
  if (!Number.isFinite(serial)) return null;
  const ms = Date.UTC(1899, 11, 30) + Math.round(serial * 86_400_000);
  const utc = new Date(ms);
  if (Number.isNaN(utc.getTime())) return null;
  const y = utc.getUTCFullYear();
  const mo = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  const hh = String(utc.getUTCHours()).padStart(2, "0");
  const mm = String(utc.getUTCMinutes()).padStart(2, "0");
  const ss = String(utc.getUTCSeconds()).padStart(2, "0");
  return new Date(`${y}-${mo}-${d}T${hh}:${mm}:${ss}+08:00`);
}

/** Parse a wall-clock value. Missing offsets are Asia/Shanghai. Excel serials are wall-clock in Shanghai. */
export function parseDateTimeInput(input: string): Date | null {
  const raw = input.trim();
  if (!raw) return null;
  if (/^\d+(\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    if (serial > 20_000 && serial < 80_000) return excelSerialToShanghai(serial);
    return null;
  }
  const match = raw.match(DATE_RE);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4] ?? "0");
  const minute = Number(match[5] ?? "0");
  const second = Number(match[6] ?? "0");
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month) ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }
  let offset = match[7] ?? "+08:00";
  if (offset === "Z") offset = "+00:00";
  if (/^[+-]\d{4}$/.test(offset)) {
    offset = `${offset.slice(0, 3)}:${offset.slice(3)}`;
  }
  const iso = `${match[1]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}${offset}`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isYmd(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && parseDateTimeInput(value) !== null;
}
