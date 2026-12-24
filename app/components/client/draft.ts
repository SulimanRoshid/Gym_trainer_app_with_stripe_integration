import { useEffect, useState } from "react";

export type SetDraft = { key: string; kg: string; reps: string; done: boolean };
export type ItemDraft = { key: string; exercise: string; sets: SetDraft[]; /** What the plan asks for, shown in grey until it's done. */ target?: { kg: string; reps: string } };
export type WorkoutDraft = { /** Sent with the form, so a retry after losing signal can't save it twice. */ id?: string; title: string; day: string; minutes: string; effort: string; note: string; items: ItemDraft[]; /** When the first set was ticked. */ started: number | null };
export type Saved = { v: 1; plan: string | null; from: string; work: WorkoutDraft };

/** One unfinished workout per person on this device. */
export const draftKey = (userId: string) => `gymapp:workout:${userId}`;

export function readDraft(key: string): Saved | null {
  try {
    const d = JSON.parse(localStorage.getItem(key) ?? "null") as Saved | null;
    const ok = d?.v === 1 && Array.isArray(d.work?.items) && d.work.items.every((i) => typeof i.exercise === "string" && Array.isArray(i.sets));
    return ok ? d : null;
  } catch {
    return null;
  }
}
export function writeDraft(key: string, d: Saved) {
  try { localStorage.setItem(key, JSON.stringify(d)); } catch { /* Private browsing or a full disk: the form still works. */ }
}
export function clearDraft(key: string) {
  try { localStorage.removeItem(key); } catch { /* Nothing was stored. */ }
}
/** The unfinished workout on this device, and where to carry on with it. Null until the page has hydrated. */
export function useUnfinished(key: string) {
  const [found, setFound] = useState<{ from: string; to: string } | null>(null);
  useEffect(() => {
    const d = readDraft(key);
    setFound(d && { from: d.from, to: `/app/log/new${d.plan ? `?plan=${d.plan}` : ""}` });
  }, [key]);
  return found;
}
