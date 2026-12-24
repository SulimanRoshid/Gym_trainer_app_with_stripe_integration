import { addDays, weekStart } from "./slots.ts";

export type SetRow = { reps: number; kg: number | null };
export type Entry = { exercise: string; sets: SetRow[] };
export type Workout = { id: string; day: string; title: string; entries: Entry[]; minutes: number | null; effort: number | null; note: string; created_at: number };
export type PlanEntry = { exercise: string; sets: number; reps: number; kg: number | null };
export type Plan = { id: string; user_id: string | null; title: string; entries: PlanEntry[]; note: string; created_at: number };
export type Point = { label: string; value: number };

export const EXERCISES = ["Back squat", "Front squat", "Deadlift", "Romanian deadlift", "Bench press", "Overhead press", "Barbell row", "Pull-up", "Lat pulldown", "Dumbbell press", "Dumbbell row", "Lunge", "Leg press", "Hip thrust", "Kettlebell swing", "Press-up", "Plank", "Bicep curl", "Tricep dip", "Calf raise"];

const num = (v: unknown, min: number, max: number, dp = 0) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? Number(n.toFixed(dp)) : undefined;
};
const name = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, 60) : "");
const list = (raw: unknown, max: number): Record<string, unknown>[] | null => {
  try {
    const v = JSON.parse(String(raw ?? "[]"));
    return Array.isArray(v) && v.length <= max && v.every((x) => x && typeof x === "object") ? v : null;
  } catch {
    return null;
  }
};
/** Reads a workout form's entries. Null means they weren't valid. Rows left blank are dropped. */
export function readEntries(raw: unknown): Entry[] | null {
  const rows = list(raw, 20);
  if (!rows) return null;
  const out: Entry[] = [];
  for (const r of rows) {
    const exercise = name(r.exercise);
    if (!Array.isArray(r.sets) || r.sets.length > 15) return null;
    const sets: SetRow[] = [];
    for (const s of r.sets as Record<string, unknown>[]) {
      const reps = num(s?.reps, 1, 500), kg = num(s?.kg, 0, 600, 2);
      if (reps === undefined || kg === undefined) return null;
      if (reps !== null) sets.push({ reps, kg });
    }
    if (exercise && sets.length) out.push({ exercise, sets });
  }
  return out;
}
export function readPlan(raw: unknown): PlanEntry[] | null {
  const rows = list(raw, 20);
  if (!rows) return null;
  const out: PlanEntry[] = [];
  for (const r of rows) {
    const exercise = name(r.exercise), sets = num(r.sets, 1, 15), reps = num(r.reps, 1, 500), kg = num(r.kg, 0, 600, 2);
    if (!exercise) continue;
    if (!sets || !reps || kg === undefined) return null;
    out.push({ exercise, sets, reps, kg });
  }
  return out.length ? out : null;
}

export const volume = (w: Workout) => w.entries.reduce((a, e) => a + e.sets.reduce((b, s) => b + s.reps * (s.kg ?? 0), 0), 0);
/** Epley estimate. Above 10 reps it drifts too far to be worth showing. */
export const oneRepMax = (s: SetRow) => (!s.kg || s.reps > 10 ? null : s.reps === 1 ? s.kg : s.kg * (1 + s.reps / 30));

/** One point per week, oldest first, with quiet weeks shown as zero. */
export function weekly(workouts: Workout[], today: string, weeks: number, of: (w: Workout) => number): (Point & { week: string })[] {
  const first = addDays(weekStart(today), -7 * (weeks - 1));
  const out = Array.from({ length: weeks }, (_, i) => ({ week: addDays(first, i * 7), label: "", value: 0 }));
  for (const w of workouts) {
    const row = out.find((o) => o.week === weekStart(w.day));
    if (row) row.value += of(w);
  }
  return out;
}
/** Weeks in a row that hit the goal. This week counts once met, and doesn't break the run before then. */
export function streak(workouts: Workout[], today: string, goal: number) {
  const days = new Map<string, Set<string>>();
  for (const w of workouts) days.set(weekStart(w.day), (days.get(weekStart(w.day)) ?? new Set()).add(w.day));
  const met = (week: string) => (days.get(week)?.size ?? 0) >= goal;
  let week = weekStart(today), n = met(week) ? 1 : 0;
  while (met((week = addDays(week, -7)))) n++;
  return n;
}
/** Best estimated one-rep max on each day an exercise was done, oldest first. */
export function strength(workouts: Workout[], exercise: string) {
  const best = new Map<string, number>();
  for (const w of workouts)
    for (const e of w.entries)
      if (e.exercise === exercise)
        for (const s of e.sets) {
          const v = oneRepMax(s);
          if (v) best.set(w.day, Math.max(best.get(w.day) ?? 0, v));
        }
  return [...best].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, value: Math.round(v * 2) / 2 }));
}
/** What was done last time, for filling in the next workout. Expects newest first. */
export function lastTime(workouts: Workout[]) {
  const out: Record<string, SetRow[]> = {};
  for (const w of workouts) for (const e of w.entries) out[e.exercise] ??= e.sets;
  return out;
}
/** Exercises with enough history to chart, most often done first. */
export function tracked(workouts: Workout[]) {
  const n = new Map<string, number>();
  for (const w of workouts) for (const e of w.entries) if (e.sets.some(oneRepMax)) n.set(e.exercise, (n.get(e.exercise) ?? 0) + 1);
  return [...n].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).map(([e]) => e);
}
export const setText = (s: SetRow) => (s.kg ? `${s.reps} × ${s.kg} kg` : `${s.reps} reps`);
