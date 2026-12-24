import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { EXERCISES, type Plan, type PlanEntry } from "../../lib/training";
import { Card, Problem } from "../shell";
import { Confirm, useDone, type Reply } from "./bits";

export type PlanView = Pick<Plan, "id" | "title" | "note" | "entries">;
export const planView = ({ id, title, note, entries }: Plan): PlanView => ({ id, title, note, entries });

type Row = { key: number; exercise: string; sets: string; reps: string; kg: string };
const row = (key: number, e: PlanEntry): Row => ({ key, exercise: e.exercise, sets: String(e.sets), reps: String(e.reps), kg: e.kg === null ? "" : String(e.kg) });
const MOST = 20;

/** Writes a workout, as a template or for one client. Posts intent=save with `entries` as JSON. */
export function PlanEditor({ plan, heading, onClose }: { plan?: PlanView; heading: string; onClose: () => void }) {
  const f = useFetcher<Reply>(), id = useId(), list = useRef<HTMLOListElement>(null), next = useRef(plan?.entries.length ?? 1);
  const [rows, setRows] = useState<Row[]>(() => (plan?.entries ?? [{ exercise: "", sets: 3, reps: 10, kg: null }]).map((e, i) => row(i, e)));
  const [said, say] = useState("");
  // Where the keyboard should be once a row has been added, moved or removed.
  const [focus, setFocus] = useState<{ key: number; on: string } | null>(null);
  const busy = f.state !== "idle";
  useDone(f, onClose);
  useEffect(() => {
    if (focus) list.current?.querySelector<HTMLElement>(`[data-row="${focus.key}"] [data-on="${focus.on}"]`)?.focus();
  }, [focus]);

  const set = (key: number, field: keyof Row) => (e: React.ChangeEvent<HTMLInputElement>) => { const v = e.target.value; setRows((all) => all.map((r) => (r.key === key ? { ...r, [field]: v } : r))); };
  const called = (r: Row, i: number) => r.exercise.trim() || `exercise ${i + 1}`;
  const add = () => {
    const last = rows.at(-1), key = next.current++;
    setRows([...rows, { key, exercise: "", sets: last?.sets ?? "3", reps: last?.reps ?? "10", kg: "" }]);
    setFocus({ key, on: "exercise" });
  };
  const move = (i: number, by: 1 | -1) => {
    const to = i + by, all = [...rows], [r] = all.splice(i, 1);
    all.splice(to, 0, r!);
    setRows(all);
    const end = to === 0 || to === all.length - 1;
    setFocus({ key: r!.key, on: (by < 0) === !end ? "up" : "down" });
    say(`${called(r!, i)} is now number ${to + 1}.`);
  };
  const remove = (i: number) => {
    const all = rows.filter((_, x) => x !== i), near = all[Math.min(i, all.length - 1)]!;
    setRows(all);
    setFocus({ key: near.key, on: "exercise" });
    say(`${called(rows[i]!, i)} removed.`);
  };
  return (
    <Card title={heading} className="co-editor">
      <f.Form method="post">
        <input type="hidden" name="intent" value="save" />
        {plan && <input type="hidden" name="plan" value={plan.id} />}
        <input type="hidden" name="entries" value={JSON.stringify(rows.map(({ key: _, ...r }) => r))} />
        <label className="field"><span>Workout name</span><input name="title" defaultValue={plan?.title} maxLength={80} required autoFocus autoComplete="off" /></label>
        <fieldset>
          <legend>Exercises</legend>
          <ol ref={list}>
            {rows.map((r, i) => (
              <li key={r.key} data-row={r.key} className="co-ex">
                <label className="field name"><span>Exercise</span><input data-on="exercise" list={id} value={r.exercise} onChange={set(r.key, "exercise")} maxLength={60} required autoComplete="off" /></label>
                <label className="field"><span>Sets</span><input type="number" inputMode="numeric" min={1} max={15} required value={r.sets} onChange={set(r.key, "sets")} /></label>
                <label className="field"><span>Reps</span><input type="number" inputMode="numeric" min={1} max={500} required value={r.reps} onChange={set(r.key, "reps")} /></label>
                <label className="field"><span>Weight, kg</span><input type="number" inputMode="decimal" min={0} max={600} step="any" placeholder="None" value={r.kg} onChange={set(r.key, "kg")} /></label>
                <div className="co-tools" role="group" aria-label={`Change ${called(r, i)}`}>
                  <button type="button" data-on="up" aria-label={`Move ${called(r, i)} up`} title="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp aria-hidden /></button>
                  <button type="button" data-on="down" aria-label={`Move ${called(r, i)} down`} title="Move down" disabled={i === rows.length - 1} onClick={() => move(i, 1)}><ArrowDown aria-hidden /></button>
                  <button type="button" aria-label={`Remove ${called(r, i)}`} title="Remove" disabled={rows.length === 1} onClick={() => remove(i)}><Trash2 aria-hidden /></button>
                </div>
              </li>
            ))}
          </ol>
          <datalist id={id}>{EXERCISES.map((e) => <option key={e} value={e} />)}</datalist>
          <p className="sr" aria-live="polite">{said}</p>
          <button type="button" className="btn small ghost" onClick={add} disabled={rows.length >= MOST}><Plus aria-hidden />Add exercise</button>
          {rows.length >= MOST && <p className="fine">A workout can have up to {MOST} exercises.</p>}
        </fieldset>
        <label className="field"><span>Note for the client, optional</span><textarea name="note" defaultValue={plan?.note} maxLength={1000} rows={3} /></label>
        {!busy && <Problem>{f.data?.error}</Problem>}
        <div className="acts">
          <button className="btn small" disabled={busy}>{busy ? "Saving" : "Save workout"}</button>
          <button type="button" className="btn small ghost" onClick={onClose} disabled={busy}>Cancel</button>
        </div>
      </f.Form>
    </Card>
  );
}

/** One saved workout, with editing in place. */
export function PlanCard({ plan, about }: { plan: PlanView; /** What deleting it means, for the dialog. */ about: string }) {
  const [editing, setEditing] = useState(false), edit = useRef<HTMLButtonElement>(null), was = useRef(false);
  useEffect(() => {
    if (was.current && !editing) edit.current?.focus();
    was.current = editing;
  }, [editing]);
  if (editing) return <PlanEditor plan={plan} heading={`Edit ${plan.title}`} onClose={() => setEditing(false)} />;
  return (
    <Card title={plan.title} aside={<span>{plan.entries.length} {plan.entries.length === 1 ? "exercise" : "exercises"}</span>} className="co-plan">
      <ol>{plan.entries.map((e, i) => <li key={i}><span>{e.exercise}</span><span className="mono">{e.sets} × {e.reps}{e.kg ? <small> {e.kg} kg</small> : null}</span></li>)}</ol>
      {plan.note && <p className="co-said">{plan.note}</p>}
      <div className="acts">
        <button ref={edit} type="button" className="btn small ghost" aria-label={`Edit ${plan.title}`} onClick={() => setEditing(true)}>Edit</button>
        <Confirm className="btn small ghost" label={`Delete ${plan.title}`} title={`Delete ${plan.title}?`} body={about} yes="Delete" fields={{ intent: "delete", plan: plan.id }}>Delete</Confirm>
      </div>
    </Card>
  );
}
