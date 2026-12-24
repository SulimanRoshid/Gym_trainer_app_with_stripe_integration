import type { Trainer } from "./trainers";
const TZ = "Europe/London";
const DAYS = 14;
// Gyms are closed. Fixed dates only: Easter and the May and August bank holidays move each year.
const CLOSED = new Set(["12-25", "12-26", "01-01"]);
export const closed = (day: string) => CLOSED.has(day.slice(5));
const NOTICE_MS = 12 * 3600_000;

const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const read = (d: Date) => Object.fromEntries(parts.formatToParts(d).map((p) => [p.type, Number(p.value)]));

/** The UTC instant of a London wall-clock hour, correct across clock changes. */
export function london(y: number, m: number, d: number, hour: number) {
  const guess = Date.UTC(y, m - 1, d, hour);
  const p = read(new Date(guess));
  const shown = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!);
  return new Date(guess - (shown - guess));
}

/** Every slot a trainer offers over the next two weeks, ignoring bookings. */
export function offered(t: Pick<Trainer, "week">, now = new Date(), off: ReadonlySet<string> = new Set()) {
  const p = read(now);
  const out: string[] = [];
  for (let i = 0; i <= DAYS; i++) {
    const day = new Date(Date.UTC(p.year!, p.month! - 1, p.day! + i));
    const iso = day.toISOString().slice(0, 10);
    if (closed(iso) || off.has(iso)) continue;
    for (const hour of t.week[day.getUTCDay()]!) {
      const start = london(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), hour);
      if (start.getTime() - now.getTime() >= NOTICE_MS) out.push(start.toISOString());
    }
  }
  return out;
}

const fmt = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...o });
  return (iso: string) => f.format(new Date(iso));
};
export const dayKey = fmt({ year: "numeric", month: "2-digit", day: "2-digit" });
export const weekday = fmt({ weekday: "short" });
export const dayNum = fmt({ day: "numeric" });
export const month = fmt({ month: "short" });
export const time = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const longDate = fmt({ weekday: "long", day: "numeric", month: "long" });
export const shortSlot = (iso: string) => `${weekday(iso)} ${dayNum(iso)} ${month(iso)}, ${time(iso)}`;
/** A session's calendar day in London, as YYYY-MM-DD. */
export const londonDay = (at: string | number | Date = Date.now()) => {
  const p = read(new Date(at));
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
};
export const addDays = (day: string, n: number) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400_000).toISOString().slice(0, 10);
/** A real YYYY-MM-DD day. */
export const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
/** The Monday that starts a day's week. */
export const weekStart = (day: string) => addDays(day, -((new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7));
const dayFmt = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o });
  return (day: string) => f.format(new Date(day + "T00:00:00Z"));
};
/** For plain YYYY-MM-DD days, which have no time or zone. */
export const shortDay = dayFmt({ day: "numeric", month: "short" });
export const fullDay = dayFmt({ weekday: "long", day: "numeric", month: "long" });
