import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";
import type { Route } from "./+types/workout";
import { clearDraft, draftKey } from "../../components/client/draft";
import { who } from "../../components/client/format";
import { keep } from "../../components/client/keep";
import { Modal } from "../../components/client/parts";
import { WorkoutForm } from "../../components/client/workout-form";
import { PageHead } from "../../components/shell";
import { londonDay, shortDay } from "../../lib/slots";
import { lastTime, type SetRow } from "../../lib/training";
import { clientContext } from "../../server/access.server";
import { deleteWorkout, myPlans, saveWorkout, workout, workouts } from "../../server/training.server";

export const meta: Route.MetaFunction = ({ params }) => [{ title: `${params.id ? "Edit workout" : "Log workout"} | gymapp` }];

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const { user } = context.get(clientContext);
  const logs = await workouts(user.id), today = londonDay();
  // Most often done first, for the quick picks.
  const often = new Map<string, number>();
  for (const w of logs) for (const e of w.entries) often.set(e.exercise, (often.get(e.exercise) ?? 0) + 1);
  const names = [...often].sort((a, b) => b[1] - a[1]).map(([n]) => n);

  if (params.id) {
    const w = await workout(user.id, params.id);
    if (!w) throw data(null, 404);
    const { created_at, entries, id, ...rest } = w;
    const before = logs.filter((x) => x.day < w.day || (x.day === w.day && x.created_at < created_at));
    return { id, today, names, last: lastTime(before), start: { ...rest, items: entries as { exercise: string; sets: SetRow[]; target?: SetRow }[] }, from: null, draft: null };
  }
  const planId = new URL(request.url).searchParams.get("plan");
  const plan = planId ? (await myPlans(user.id)).find((p) => p.id === planId) : undefined;
  // The trainer may have removed it. An unfinished workout started from it is still on the device.
  if (planId && !plan) throw redirect("/app/log/new");
  const none = { reps: 0, kg: null };
  const items = plan
    ? plan.entries.map((e) => ({ exercise: e.exercise, sets: Array.from({ length: e.sets }, () => none), target: { reps: e.reps, kg: e.kg } }))
    : [{ exercise: "", sets: [none] }];
  return {
    id: null, today, names, last: lastTime(logs),
    start: { day: today, title: plan?.title ?? "", minutes: null, effort: null, note: "", items: items as { exercise: string; sets: SetRow[]; target?: SetRow }[] },
    from: plan ? { trainer: who(plan.trainer_id).name, note: plan.note } : null,
    draft: { key: draftKey(user.id), plan: plan?.id ?? null },
  };
}

type Outcome = { error: string } | { go: string; clear: string | null };
export async function action({ context, params, request }: Route.ActionArgs) {
  const { user } = context.get(clientContext);
  if (params.id && !(await workout(user.id, params.id))) throw data(null, 404);
  const form = await request.formData();
  if (params.id && form.get("intent") === "delete") {
    await deleteWorkout(user.id, params.id);
    return data<Outcome>({ go: "/app/log?done=deleted", clear: null });
  }
  const r = await saveWorkout(user.id, form, params.id);
  if ("error" in r) return data<Outcome>(r, 400);
  return data<Outcome>({ go: `/app/log?done=saved&id=${r.id}`, clear: params.id ? null : draftKey(user.id) });
}
/** The unfinished copy is only cleared once the server has the workout, and losing signal keeps everything on screen. */
export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  const r = await keep<Outcome>(() => serverAction());
  if ("error" in r.data) return r;
  if (r.data.clear) clearDraft(r.data.clear);
  return redirect(r.data.go);
}

export default function WorkoutPage({ loaderData: d, actionData }: Route.ComponentProps) {
  const [ask, setAsk] = useState(false);
  const busy = useNavigation().state !== "idle";
  const error = actionData && "error" in actionData ? actionData.error : null;
  return (
    <>
      <Link to={d.from ? "/app/plan" : "/app/log"} className="back"><ArrowLeft aria-hidden />{d.from ? "Plan" : "Workouts"}</Link>
      <PageHead title={d.id ? "Edit workout" : d.from ? d.start.title : "Log workout"} sub={d.id ? `${d.start.title}, ${shortDay(d.start.day)}` : d.from ? <>{d.from.note || `Set by ${d.from.trainer}.`}</> : undefined}>
        {d.id && <button type="button" className="btn bad small" onClick={() => setAsk(true)}>Delete workout</button>}
      </PageHead>
      {!d.id && <p className="fine">{d.from || d.names.length ? "Tick a set when you finish it. If it's empty, the grey numbers are used." : "Tick a set when you finish it, and a rest timer starts."}</p>}
      <WorkoutForm key={d.id ?? `new-${d.draft?.plan}`} start={d.start} today={d.today} last={d.last} names={d.names} error={error} draft={d.draft ?? undefined} />
      <Modal open={ask} onClose={() => setAsk(false)} title="Delete this workout?">
        <p>{d.start.title} on {shortDay(d.start.day)} will be removed from your log and trends. This can't be undone.</p>
        <Form method="post" className="acts">
          <button className="btn bad" name="intent" value="delete" disabled={busy}>{busy ? "Deleting" : "Delete workout"}</button>
          <button type="button" className="btn ghost" onClick={() => setAsk(false)}>Keep it</button>
        </Form>
      </Modal>
    </>
  );
}
