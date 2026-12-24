import { Check, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { data, useFetcher } from "react-router";
import type { Route } from "./+types/reminders";
import { dated } from "../../components/client/format";
import { keep } from "../../components/client/keep";
import { Act, type Result } from "../../components/client/parts";
import { Todo } from "../../components/client/todo";
import { Card, Empty, PageHead, Problem } from "../../components/shell";
import { londonDay } from "../../lib/slots";
import { clientContext } from "../../server/access.server";
import { addGoal, addReminder, deleteGoal, deleteReminder, dueToday, goals, reminders, tickReminder, toggleGoal } from "../../server/training.server";

export const meta: Route.MetaFunction = () => [{ title: "Reminders | gymapp" }];

const WEEK = [["1", "Mon"], ["2", "Tue"], ["3", "Wed"], ["4", "Thu"], ["5", "Fri"], ["6", "Sat"], ["0", "Sun"]] as const;
const LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function daysText(days: string) {
  if (days === "1111111") return "Every day";
  if (days === "0111110") return "Weekdays";
  if (days === "1000001") return "Weekends";
  const on = WEEK.filter(([d]) => days[Number(d)] === "1");
  return on.length === 1 ? `${LONG[Number(on[0]![0])]}s` : on.map(([, n]) => n).join(", ");
}

export async function loader({ context }: Route.LoaderArgs) {
  const { user } = context.get(clientContext);
  const today = londonDay();
  const [list, aims] = await Promise.all([reminders(user.id), goals(user.id)]);
  return {
    today, email: user.demo_id ? null : user.email,
    due: dueToday(list, today).map((r) => ({ id: r.id, title: r.title, at: r.at, done: r.done })),
    all: list.map((r) => ({ id: r.id, title: r.title, when: `${daysText(r.days)} at ${r.at}`, email: r.email === 1 })),
    goals: aims.map((g) => ({ id: g.id, title: g.title, done: g.done_at ? dated(londonDay(g.done_at), today) : null, due: g.due && dated(g.due, today), late: !!g.due && !g.done_at && g.due < today })),
  };
}
export async function action({ context, request }: Route.ActionArgs) {
  const { user } = context.get(clientContext);
  const form = await request.formData(), id = String(form.get("id")), intent = form.get("intent");
  let error: string | null = null;
  if (intent === "tick") await tickReminder(user.id, id);
  else if (intent === "delete-reminder") await deleteReminder(user.id, id);
  else if (intent === "toggle-goal") await toggleGoal(user.id, id);
  else if (intent === "delete-goal") await deleteGoal(user.id, id);
  else if (intent === "add-reminder") {
    // Demo addresses don't exist, so nothing is ever set to be sent to them.
    if (user.demo_id) form.delete("email");
    error = await addReminder(user.id, form);
  } else if (intent === "add-goal") error = await addGoal(user.id, form);
  else throw data(null, 400);
  return error ? data<Result>({ error }, 400) : data<Result>({ ok: "Saved." });
}
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => keep(() => serverAction());

function useAdd() {
  const f = useFetcher<Result>(), ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (f.data?.ok) ref.current?.reset(); }, [f.data]);
  return { f, ref, busy: f.state !== "idle" };
}
export default function RemindersPage({ loaderData: d }: Route.ComponentProps) {
  const rem = useAdd(), goal = useAdd();
  return (
    <>
      <PageHead title="Reminders and goals" />
      <div className="c-two">
        <div className="c-stack">
          <Card title="Today">{d.due.length ? <Todo list={d.due} /> : <Empty>Nothing to remember today.</Empty>}</Card>
          <Card title="All reminders">
            {!d.all.length && <Empty>Add one for the things you forget: packing your bag, weighing in, going to bed on time.</Empty>}
            <ul className="rows">{d.all.map((r) => <li key={r.id}><div><b>{r.title}</b><small>{r.when}{r.email && ", by email"}</small></div><Act fields={{ intent: "delete-reminder", id: r.id }} className="c-icon" label={`Delete ${r.title}`}><Trash2 aria-hidden /></Act></li>)}</ul>
          </Card>
          <Card title="New reminder">
            <rem.f.Form method="post" ref={rem.ref} className="c-form">
              <input type="hidden" name="intent" value="add-reminder" />
              <label className="field"><span>Remind me to</span><input name="title" maxLength={80} required autoComplete="off" placeholder="Pack gym bag" /></label>
              <fieldset><legend>On</legend><div className="c-days">{WEEK.map(([v, n]) => <label key={v}><input type="checkbox" name="day" value={v} /><span aria-hidden>{n}</span><span className="sr">{LONG[Number(v)]}</span></label>)}</div></fieldset>
              <label className="field c-short"><span>At</span><input type="time" name="at" required defaultValue="07:00" /></label>
              {d.email && <label className="c-check"><input type="checkbox" name="email" /><span>Email me too<small>Sent to {d.email}, usually within 15 minutes of the time.</small></span></label>}
              <Problem>{rem.busy ? null : rem.f.data?.error}</Problem>
              <button className="btn" disabled={rem.busy}>{rem.busy ? "Adding" : "Add reminder"}</button>
              <p className="sr" role="status">{rem.f.data?.ok}</p>
            </rem.f.Form>
          </Card>
        </div>
        <div className="c-stack">
          <Card title="Goals">
            {!d.goals.length && <Empty>Set something to work towards, such as a lift, a distance or a habit.</Empty>}
            <ul className="rows c-todo">
              {d.goals.map((g) => (
                <li key={g.id} className={g.done ? "done" : undefined}>
                  <Act fields={{ intent: "toggle-goal", id: g.id }} className={`c-tick${g.done ? " on" : ""}`} label={g.done ? `Mark ${g.title} as not reached` : `Mark ${g.title} as reached`}><Check aria-hidden /></Act>
                  <div className="c-what"><b>{g.title}</b>{(g.done || g.due) && <small>{g.done ? `Reached ${g.done}` : g.late ? `Was due ${g.due}` : `By ${g.due}`}</small>}</div>
                  <Act fields={{ intent: "delete-goal", id: g.id }} className="c-icon" label={`Delete ${g.title}`}><Trash2 aria-hidden /></Act>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="New goal">
            <goal.f.Form method="post" ref={goal.ref} className="c-form">
              <input type="hidden" name="intent" value="add-goal" />
              <label className="field"><span>I want to</span><input name="title" maxLength={120} required autoComplete="off" placeholder="Squat 100 kg" /></label>
              <label className="field c-short"><span>By (optional)</span><input type="date" name="due" min={d.today} /></label>
              <Problem>{goal.busy ? null : goal.f.data?.error}</Problem>
              <button className="btn ghost" disabled={goal.busy}>{goal.busy ? "Adding" : "Add goal"}</button>
              <p className="sr" role="status">{goal.f.data?.ok}</p>
            </goal.f.Form>
          </Card>
        </div>
      </div>
    </>
  );
}
