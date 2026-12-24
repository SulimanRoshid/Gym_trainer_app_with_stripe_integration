import { Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { data, Link, useFetcher, useSearchParams } from "react-router";
import type { Route } from "./+types/trends";
import { dated, kilos, trainingDays } from "../../components/client/format";
import { keep } from "../../components/client/keep";
import { Act, type Result } from "../../components/client/parts";
import { Bars, Line, type Datum } from "../../components/charts";
import { Card, Empty, PageHead, Problem } from "../../components/shell";
import { addDays, londonDay, shortDay, weekStart } from "../../lib/slots";
import { strength, tracked, weekly, type Workout } from "../../lib/training";
import { clientContext } from "../../server/access.server";
import { deleteWeight, saveWeight, weights, workouts } from "../../server/training.server";

export const meta: Route.MetaFunction = () => [{ title: "Trends | gymapp" }];

const PERIODS = { "12": "12 weeks", "24": "6 months", "52": "12 months" } as const;
type Period = keyof typeof PERIODS;
const dayNumber = (day: string) => Date.parse(day) / 86400_000;

export async function loader({ context, request }: Route.LoaderArgs) {
  const { user } = context.get(clientContext);
  const q = new URL(request.url).searchParams, today = londonDay();
  const [logs, body] = await Promise.all([workouts(user.id), weights(user.id)]);
  const names = tracked(logs), asked = q.get("exercise");
  const exercise = asked && names.includes(asked) ? asked : (names[0] ?? null);
  const period = (q.get("period") ?? "") in PERIODS ? (q.get("period") as Period) : "12";
  const weeks = Number(period), from = addDays(weekStart(today), -7 * (weeks - 1)), block = weeks / (weeks === 52 ? 13 : 12);

  /** One bar a week for 12 weeks. Longer periods average a few weeks into each bar, so every bar stays readable. */
  const bars = (list: Workout[], of: (w: Workout) => number, dp: number): Datum[] => {
    const all = weekly(list, today, weeks, of);
    return Array.from({ length: weeks / block }, (_, i) => {
      const part = all.slice(i * block, (i + 1) * block);
      return {
        label: shortDay(part[0]!.week), value: Number((part.reduce((n, p) => n + p.value, 0) / block).toFixed(dp)),
        name: block === 1 ? `Week of ${dated(part[0]!.week, today)}` : `${shortDay(part[0]!.week)} to ${dated(addDays(part.at(-1)!.week, 6), today)}`,
      };
    });
  };
  const lifted = (w: Workout) => w.entries.filter((e) => e.exercise === exercise).reduce((n, e) => n + e.sets.reduce((m, s) => m + s.reps * (s.kg ?? 0), 0), 0);
  const line = (list: { day: string; value: number }[]) => {
    const shown = list.filter((p) => p.day >= from);
    return { data: shown.map((p) => ({ label: shortDay(p.day), name: dated(p.day, today), value: p.value })), x: shown.map((p) => dayNumber(p.day)) };
  };
  return {
    today, goal: user.weekly_goal, names, exercise, period, block, any: logs.length > 0,
    days: bars(trainingDays(logs), () => 1, 1),
    max: exercise ? line(strength(logs, exercise)) : null,
    lifted: exercise ? bars(logs, lifted, 0) : null,
    body: line(body.map((w) => ({ day: w.day, value: w.kg }))),
    entries: body.slice().reverse().map((w) => ({ ...w, name: dated(w.day, today) })),
  };
}
export async function action({ context, request }: Route.ActionArgs) {
  const { user } = context.get(clientContext);
  const form = await request.formData();
  if (form.get("intent") === "delete") {
    await deleteWeight(user.id, String(form.get("day")));
    return data<Result>({});
  }
  form.set("kg", String(form.get("kg") ?? "").trim().replace(",", "."));
  const error = await saveWeight(user.id, form);
  return error ? data<Result>({ error }, 400) : data<Result>({ ok: "Saved." });
}
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => keep(() => serverAction());

export default function TrendsPage({ loaderData: d }: Route.ComponentProps) {
  const [params, setParams] = useSearchParams();
  const pick = (k: string, v: string) => { const p = new URLSearchParams(params); p.set(k, v); setParams(p, { replace: true, preventScrollReset: true }); };
  const every = d.block > 1 ? `Average over ${d.block} weeks` : undefined;
  const older = d.entries.slice(5);
  return (
    <>
      <PageHead title="Trends" />
      {(d.any || d.entries.length > 0) && (
        <div className="c-filters">
          <label className="field"><span>Period</span><select value={d.period} onChange={(e) => pick("period", e.target.value)}>{Object.entries(PERIODS).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          {d.exercise && <label className="field"><span>Exercise</span><select value={d.exercise} onChange={(e) => pick("exercise", e.target.value)}>{d.names.map((n) => <option key={n}>{n}</option>)}</select></label>}
        </div>
      )}
      <div className="c-two">
        <Card title="Training days per week" aside={every && <span>{every}</span>}>
          {d.any ? <Bars data={d.days} goal={d.goal} label="Training days per week" />
            : <Empty action={<Link className="btn" to="/app/log/new">Log a workout</Link>}>Log a workout to see how many days you train each week against your goal of {d.goal}.</Empty>}
        </Card>
        <Card title={d.exercise ? `${d.exercise}: estimated one-rep max` : "Estimated one-rep max"}>
          {d.max?.data.length ? <><Line data={d.max.data} x={d.max.x} unit="kg" label={`${d.exercise}, estimated one-rep max`} /><p className="fine">Worked out from your best set of 10 reps or fewer each day. It's an estimate, not a tested lift.</p></>
            : <Empty>{d.exercise ? `No sets of ${d.exercise} with 10 reps or fewer in this period. Choose a longer one.` : "Log the same lift in two workouts, with a weight and 10 reps or fewer, and its estimate appears here."}</Empty>}
        </Card>
        <Card title={d.exercise ? `${d.exercise}: weight lifted per week` : "Weight lifted per week"} aside={d.exercise && every ? <span>{every}</span> : undefined}>
          {d.lifted ? <><Bars data={d.lifted} unit="kg" label={`${d.exercise}, weight lifted per week`} /><p className="fine">Weight times reps, added up over every set.</p></>
            : <Empty>Weight times reps for a lift, added up each week. It appears with your second workout of the same lift.</Empty>}
        </Card>
        <Card title="Body weight">
          {d.body.data.length > 0 ? <Line data={d.body.data} x={d.body.x} unit="kg" label="Body weight" />
            : <Empty>{d.entries.length ? "No weights in this period. Choose a longer one." : "Add your weight now and again to see the direction it's going. It's optional."}</Empty>}
          <AddWeight today={d.today} />
          {d.entries.length > 0 && <ul className="rows c-tight">{d.entries.slice(0, 5).map((w) => <Weight key={w.day} w={w} />)}</ul>}
          {older.length > 0 && <details className="c-more"><summary>Show {older.length} older</summary><ul className="rows c-tight">{older.map((w) => <Weight key={w.day} w={w} />)}</ul></details>}
        </Card>
      </div>
    </>
  );
}
const Weight = ({ w }: { w: { day: string; kg: number; name: string } }) => (
  <li><span>{w.name}</span><span className="c-end"><b>{kilos(w.kg)}</b><Act fields={{ intent: "delete", day: w.day }} className="c-icon" label={`Delete ${kilos(w.kg)} from ${w.name}`}><Trash2 aria-hidden /></Act></span></li>
);
function AddWeight({ today }: { today: string }) {
  const f = useFetcher<Result>(), form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (f.data?.ok) form.current?.reset(); }, [f.data]);
  return (
    <f.Form method="post" ref={form} className="c-inline">
      <label className="field"><span>Weight, kg</span><input name="kg" inputMode="decimal" autoComplete="off" required /></label>
      <label className="field"><span>Date</span><input type="date" name="day" defaultValue={today} max={today} required /></label>
      <button className="btn ghost" disabled={f.state !== "idle"}>{f.state !== "idle" ? "Saving" : "Add weight"}</button>
      <Problem>{f.data?.error}</Problem>
      <p className="sr" role="status">{f.data?.ok}</p>
    </f.Form>
  );
}
