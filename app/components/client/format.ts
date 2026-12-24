import { addDays, fullDay, londonDay, longDate, shortDay, time, weekStart } from "../../lib/slots";
import { trainer } from "../../lib/trainers";
import type { Plan, SetRow, Workout } from "../../lib/training";

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
export const kilos = (n: number) => `${n.toLocaleString("en-GB", { maximumFractionDigits: 2 })} kg`;
export const load = (s: SetRow) => (s.kg ? `${s.kg} kg × ${s.reps}` : `${s.reps} reps`);
export const iso = (ms: number) => new Date(ms).toISOString();

/** "3 Dec", with the year once it isn't this one. */
export const dated = (day: string, today: string) => (day.slice(0, 4) === today.slice(0, 4) ? shortDay(day) : `${shortDay(day)} ${day.slice(0, 4)}`);
export function dayName(day: string, today: string) {
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  if (day === addDays(today, 1)) return "Tomorrow";
  return day.slice(0, 4) === today.slice(0, 4) ? fullDay(day) : `${fullDay(day)} ${day.slice(0, 4)}`;
}
export function weekName(monday: string, today: string) {
  if (monday === weekStart(today)) return "This week";
  if (monday === addDays(weekStart(today), -7)) return "Last week";
  const sunday = addDays(monday, 6), first = shortDay(monday);
  return `${monday.slice(0, 7) === sunday.slice(0, 7) ? first.split(" ")[0] : first} to ${dated(sunday, today)}`;
}
/** "Tomorrow, 08:00" */
export const when = (at: string, today: string) => {
  const day = londonDay(at);
  return `${day === today || day === addDays(today, 1) ? dayName(day, today) : longDate(at)}, ${time(at)}`;
};

export type Who = { id: string; name: string; first: string; place: string };
/** Only what the pages show about a trainer. */
export function who(id: string): Who {
  const t = trainer(id);
  return t ? { id, name: t.name, first: t.name.split(" ")[0]!, place: `${t.gym}, ${t.area}` } : { id, name: "Your trainer", first: "your trainer", place: "" };
}

/** When each plan was last done, going by the workout's title. */
export function lastDone(plan: Pick<Plan, "title">, logs: Workout[]) {
  const t = plan.title.trim().toLowerCase();
  return logs.find((w) => w.title.trim().toLowerCase() === t)?.day ?? null;
}
/** The plan left longest: one never done comes first, then the one done least recently. */
export function nextPlan<P extends Plan>(plans: P[], logs: Workout[]): P | null {
  return plans.map((p) => ({ p, day: lastDone(p, logs) ?? "" })).sort((a, b) => a.day.localeCompare(b.day))[0]?.p ?? null;
}
/** The goal is counted in days trained, the same way as the streak, so two workouts in a day count once. */
export const trainingDays = (logs: Workout[]) => [...new Map(logs.map((w) => [w.day, w])).values()];
