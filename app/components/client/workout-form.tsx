import { Check, Minus, Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Form, useNavigation } from "react-router";
import { EXERCISES, type SetRow, type Workout } from "../../lib/training";
import { Problem } from "../shell";
import { clearDraft, readDraft, writeDraft, type ItemDraft, type SetDraft, type WorkoutDraft } from "./draft";
import { kilos, load, plural } from "./format";
import { RestTimer, type Rest } from "./rest-timer";

type Start = Pick<Workout, "day" | "title" | "minutes" | "effort" | "note"> & { items: { exercise: string; sets: SetRow[]; target?: SetRow }[] };
type Props = {
  start: Start; today: string; last: Record<string, SetRow[]>; names: string[]; error?: string | null;
  /** Set for a new workout: where its unfinished copy is kept, and what it was started from. */
  draft?: { key: string; plan: string | null };
};
const MAX_ITEMS = 20, MAX_SETS = 15;
const str = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const uid = () => crypto.randomUUID();
const blank = (): SetDraft => ({ key: uid(), kg: "", reps: "", done: false });
const isBlank = (s: SetDraft) => !s.kg && !s.reps && !s.done;

// Keys come from positions here, so the server and the browser agree on the first render.
const begin = (s: Start): WorkoutDraft => ({
  title: s.title, day: s.day, minutes: str(s.minutes), effort: str(s.effort), note: s.note, started: null,
  items: s.items.map((it, i) => ({
    key: `i${i}`, exercise: it.exercise, target: it.target && { kg: str(it.target.kg), reps: str(it.target.reps) },
    sets: it.sets.map((x, j) => ({ key: `i${i}s${j}`, kg: str(x.kg), reps: x.reps ? String(x.reps) : "", done: false })),
  })),
});
const counted = (i: ItemDraft) => i.sets.filter((s) => s.reps);

export function WorkoutForm({ start, today, last, names, error, draft }: Props) {
  const first = useMemo(() => begin(start), [start]);
  const [work, setWork] = useState(first);
  const [dirty, setDirty] = useState(false);
  const [restored, setRestored] = useState<{ from: string; other: boolean } | null>(null);
  const [removed, setRemoved] = useState<{ item: ItemDraft; at: number } | null>(null);
  const [rest, setRest] = useState<Rest | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const restFor = useRef(120);
  const form = useRef<HTMLFormElement>(null);
  const focus = useRef<string | null>(null);
  const busy = useNavigation().state !== "idle";
  const key = draft?.key, plan = draft?.plan ?? null;

  useEffect(() => {
    const d = key ? readDraft(key) : null;
    if (!d) return;
    setWork(d.work);
    setRestored({ from: d.from, other: d.plan !== plan });
    // Only on arrival: this must never replace what's being typed.
  }, [key]);
  useEffect(() => {
    if (key && dirty) writeDraft(key, { v: 1, plan, from: work.title || "Workout", work });
  }, [key, dirty, plan, work]);
  useEffect(() => {
    if (!focus.current) return;
    form.current?.querySelector<HTMLInputElement>(`[data-at="${focus.current}"]`)?.focus();
    focus.current = null;
  });

  const known = useMemo(() => [...new Set([...names, ...EXERCISES])], [names]);
  const lastOf = (exercise: string) => last[Object.keys(last).find((k) => same(k, exercise)) ?? ""] ?? [];
  /** What to offer in grey: the plan first, then last time. */
  const greyOf = (it: ItemDraft, j: number) => {
    const past = lastOf(it.exercise)[j];
    return it.target || past ? { kg: it.target?.kg || str(past?.kg), reps: it.target?.reps || str(past?.reps) } : null;
  };
  const change = (fn: (w: WorkoutDraft) => void) => {
    setProblem(null);
    setDirty(true);
    setWork((w) => { const n = structuredClone(w); n.id ??= uid(); fn(n); return n; });
  };
  const set = (i: number, j: number, fn: (s: SetDraft) => void) => change((w) => fn(w.items[i]!.sets[j]!));

  function rename(i: number, value: string) {
    const history = lastOf(value);
    change((w) => {
      const it = w.items[i]!;
      it.exercise = value;
      // A row for each set done last time, as long as nothing has been entered yet.
      if (history.length && !it.target && it.sets.every(isBlank)) it.sets = history.map((_, j) => it.sets[j] ?? blank());
    });
  }
  /** Keeps one spelling for each exercise, so its history stays together. */
  function settle(i: number) {
    const typed = work.items[i]!.exercise, match = known.find((n) => same(n, typed)) ?? typed.trim().replace(/\s+/g, " ");
    if (match !== typed) rename(i, match);
  }
  function add(exercise = "") {
    const k = uid(), history = lastOf(exercise);
    change((w) => { w.items.push({ key: k, exercise, sets: history.length ? history.map(blank) : [blank()] }); });
    if (!exercise) focus.current = `${k}-name`;
  }
  function addSet(i: number) {
    change((w) => {
      const it = w.items[i]!, above = it.sets.at(-1);
      it.sets.push({ ...blank(), kg: above?.kg ?? "", reps: above?.reps ?? "" });
    });
  }
  function remove(i: number) {
    setRemoved({ item: work.items[i]!, at: i });
    change((w) => { w.items.splice(i, 1); });
  }
  function tick(i: number, j: number) {
    const it = work.items[i]!, s = it.sets[j]!;
    if (s.done) return set(i, j, (x) => { x.done = false; });
    const grey = greyOf(it, j);
    const reps = s.reps || grey?.reps;
    if (!reps) { form.current?.querySelector<HTMLInputElement>(`[data-at="${s.key}-reps"]`)?.focus(); return; }
    change((w) => {
      const x = w.items[i]!.sets[j]!;
      x.kg ||= grey?.kg ?? "";
      x.reps = reps;
      x.done = true;
      w.started ??= Date.now();
    });
    setRest({ ends: Date.now() + restFor.current * 1000, total: restFor.current });
  }
  /** Points at the first thing to fix. The server checks everything again. */
  function check(): [string, string] | null {
    for (const [i, it] of work.items.entries()) {
      if (!it.exercise.trim() && it.sets.some((s) => !isBlank(s))) return [`Name exercise ${i + 1}.`, `${it.key}-name`];
      const j = it.sets.findIndex((s) => !s.reps && (s.kg || s.done));
      if (j >= 0) return [`Add the reps for set ${j + 1} of ${it.exercise}.`, `${it.sets[j]!.key}-reps`];
    }
    return null;
  }
  function submit(e: React.FormEvent) {
    const p = check();
    if (!p) return;
    e.preventDefault();
    setProblem(p[0]);
    form.current?.querySelector<HTMLInputElement>(`[data-at="${p[1]}"]`)?.focus();
  }
  /** Enter moves on rather than saving half a workout. */
  function onKeyDown(e: React.KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (e.key !== "Enter" || !(el instanceof HTMLInputElement)) return;
    e.preventDefault();
    const all = [...form.current!.querySelectorAll<HTMLInputElement>("input:not([type=hidden])")];
    all[all.indexOf(el) + 1]?.focus();
  }
  function discard() {
    clearDraft(key!);
    setWork(first);
    setDirty(false);
    setRestored(null);
    setRemoved(null);
    setRest(null);
    setProblem(null);
  }

  const sets = work.items.reduce((n, i) => n + counted(i).length, 0);
  const total = work.items.reduce((n, i) => n + counted(i).reduce((m, s) => m + Number(s.reps) * Number(s.kg || 0), 0), 0);
  const spent = work.started && work.day === today && !work.minutes ? Math.round((Date.now() - work.started) / 60_000) : 0;
  const quick = names.filter((n) => !work.items.some((i) => same(i.exercise, n))).slice(0, 6);
  const entries = JSON.stringify(work.items.map((i) => ({ exercise: i.exercise, sets: i.sets.map((s) => ({ kg: s.kg, reps: s.reps })) })));

  return (
    <Form method="post" ref={form} onSubmit={submit} onKeyDown={onKeyDown} className="c-work" noValidate>
      <input type="hidden" name="key" value={work.id ?? ""} />
      <input type="hidden" name="entries" value={entries} />
      <datalist id="exercises">{known.map((n) => <option key={n} value={n} />)}</datalist>

      <div className="c-work-main">
        {restored && (
          <div className="c-note" role="status">
            <p>{restored.other ? `This is your unfinished workout, ${restored.from}.` : "We kept your unfinished workout."}</p>
            <button type="button" className="link" onClick={discard}>{restored.other && start.title ? `Discard it and start ${start.title}` : "Discard and start again"}</button>
          </div>
        )}
        {work.items.map((it, i) => {
          const past = lastOf(it.exercise), what = it.exercise.trim() || `Exercise ${i + 1}`;
          return (
            <section key={it.key} className="panel c-ex" aria-label={what}>
              <div className="c-ex-head">
                <input data-at={`${it.key}-name`} className="c-name" list="exercises" aria-label={`Exercise ${i + 1} name`} placeholder="Exercise name" autoComplete="off" autoCapitalize="sentences" enterKeyHint="next" maxLength={60} value={it.exercise} onChange={(e) => rename(i, e.target.value)} onBlur={() => settle(i)} />
                <button type="button" className="c-icon" aria-label={`Remove ${what}`} onClick={() => remove(i)}><Trash2 aria-hidden /></button>
              </div>
              {it.target && <p className="fine">Plan: {it.target.reps} reps{it.target.kg ? ` at ${it.target.kg} kg` : ""}</p>}
              <div className="c-set c-set-head" aria-hidden><span>Set</span><span>Last time</span><span>kg</span><span>Reps</span><span>{draft ? "Done" : ""}</span></div>
              <ol>
                {it.sets.map((s, j) => {
                  const p = past[j], grey = draft ? greyOf(it, j) : null;
                  return (
                    <li key={s.key} className={`c-set${s.done ? " done" : ""}`}>
                      <span className="c-no"><span className="sr">Set </span>{j + 1}</span>
                      {p ? <button type="button" className="c-last" aria-label={`Fill set ${j + 1} with last time, ${load(p)}`} onClick={() => set(i, j, (x) => { x.kg = str(p.kg); x.reps = String(p.reps); })}>{load(p)}</button> : <span className="c-last none">{past.length || !it.exercise.trim() ? "" : "First time"}</span>}
                      <input data-at={`${s.key}-kg`} inputMode="decimal" enterKeyHint="next" autoComplete="off" aria-label={`${what}, set ${j + 1}, kg`} placeholder={grey?.kg} value={s.kg} onFocus={(e) => e.target.select()} onChange={(e) => { const v = decimal(e.target.value); set(i, j, (x) => { x.kg = v; }); }} />
                      <input data-at={`${s.key}-reps`} inputMode="numeric" enterKeyHint="next" autoComplete="off" aria-label={`${what}, set ${j + 1}, reps`} placeholder={grey?.reps} value={s.reps} onFocus={(e) => e.target.select()} onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 3); set(i, j, (x) => { x.reps = v; }); }} onBlur={() => { if (s.reps && !s.kg && grey?.kg) set(i, j, (x) => { x.kg = grey.kg; }); }} />
                      {draft
                        ? <button type="button" className="c-tick" aria-pressed={s.done} aria-label={`${what}, set ${j + 1} done`} onClick={() => tick(i, j)}><Check aria-hidden /></button>
                        : <button type="button" className="c-icon" aria-label={`Remove set ${j + 1} of ${what}`} disabled={it.sets.length === 1} onClick={() => change((w) => { w.items[i]!.sets.splice(j, 1); })}><X aria-hidden /></button>}
                    </li>
                  );
                })}
              </ol>
              <div className="c-ex-foot">
                <button type="button" className="btn ghost small" disabled={it.sets.length >= MAX_SETS} onClick={() => addSet(i)}><Plus aria-hidden />Add set</button>
                {draft && it.sets.length > 1 && <button type="button" className="c-quiet" onClick={() => change((w) => { w.items[i]!.sets.pop(); })}><Minus aria-hidden />Remove last set</button>}
              </div>
            </section>
          );
        })}
        {removed && <div className="c-note" role="status"><p>{removed.item.exercise.trim() || "Exercise"} removed.</p><button type="button" className="link" onClick={() => { change((w) => { w.items.splice(removed.at, 0, removed.item); }); setRemoved(null); }}>Undo</button></div>}
        <div className="c-add">
          <button type="button" className="btn ghost" disabled={work.items.length >= MAX_ITEMS} onClick={() => add()}><Plus aria-hidden />Add exercise</button>
          {quick.length > 0 && work.items.length < MAX_ITEMS && <div className="c-quick" role="group" aria-label="Add one you do often">{quick.map((n) => <button type="button" key={n} onClick={() => add(n)}><Plus aria-hidden />{n}</button>)}</div>}
        </div>
      </div>

      <section className="panel card-block c-details" aria-label="Details">
        <label className="field"><span>Title</span><input name="title" maxLength={80} placeholder="Workout" autoComplete="off" value={work.title} onChange={(e) => { const v = e.target.value; change((w) => { w.title = v; }); }} /></label>
        <label className="field"><span>Date</span><input type="date" name="day" max={today} required value={work.day} onChange={(e) => { const v = e.target.value; change((w) => { w.day = v; }); }} /></label>
        <div className="c-pair">
          <label className="field"><span>Minutes</span><input name="minutes" inputMode="numeric" autoComplete="off" value={work.minutes} onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 3); change((w) => { w.minutes = v; }); }} /></label>
          <label className="field"><span>Effort, 1 to 10</span>
            <select name="effort" value={work.effort} onChange={(e) => { const v = e.target.value; change((w) => { w.effort = v; }); }}>
              <option value="">Not set</option>
              {Array.from({ length: 10 }, (_, n) => <option key={n} value={n + 1}>{n + 1}{n === 0 ? ", very easy" : n === 9 ? ", all out" : ""}</option>)}
            </select>
          </label>
        </div>
        {spent >= 5 && spent <= 300 && <button type="button" className="link c-left" onClick={() => change((w) => { w.minutes = String(spent); })}>Use {spent} minutes, since your first set</button>}
        <label className="field"><span>Note</span><textarea name="note" rows={3} maxLength={1000} value={work.note} onChange={(e) => { const v = e.target.value; change((w) => { w.note = v; }); }} /></label>
      </section>

      <div className="c-save">
        <Problem>{problem ?? (busy ? null : error)}</Problem>
        <div className="c-save-row">
          {rest ? <RestTimer rest={rest} onChange={(r) => { if (r) restFor.current = r.total; setRest(r); }} />
            : <p aria-live="polite"><b>{plural(sets, "set")}</b>{total > 0 && <small>{kilos(Math.round(total))} lifted</small>}</p>}
          <button className="btn" disabled={busy}>{busy ? "Saving" : <>Save<span className={rest ? "c-roomy" : undefined}>{draft ? " workout" : " changes"}</span></>}</button>
        </div>
      </div>
    </Form>
  );
}
/** Digits and one decimal point. A comma from a European keypad counts as a point. */
function decimal(v: string) {
  const [a = "", ...b] = v.replace(/,/g, ".").replace(/[^\d.]/g, "").split(".");
  return a.slice(0, 3) + (b.length ? `.${b.join("").slice(0, 2)}` : "");
}
