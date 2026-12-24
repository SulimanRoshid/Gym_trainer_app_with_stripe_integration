import { Play } from "lucide-react";
import { Link } from "react-router";
import type { Route } from "./+types/plan";
import { dayName, lastDone, nextPlan, plural, who } from "../../components/client/format";
import { Card, Empty, PageHead } from "../../components/shell";
import { londonDay } from "../../lib/slots";
import { clientContext } from "../../server/access.server";
import { myPlans, myTrainers, workouts } from "../../server/training.server";

export const meta: Route.MetaFunction = () => [{ title: "Plan | gymapp" }];

export async function loader({ context }: Route.LoaderArgs) {
  const { user } = context.get(clientContext);
  const [plans, logs, mine] = await Promise.all([myPlans(user.id), workouts(user.id), myTrainers(user.id)]);
  const today = londonDay();
  return {
    next: nextPlan(plans, logs)?.id ?? null, trainers: mine.map((t) => who(t.trainer_id)),
    plans: plans.map((p) => {
      const last = lastDone(p, logs);
      return { id: p.id, title: p.title, entries: p.entries, note: p.note, by: who(p.trainer_id).name, last: last && dayName(last, today) };
    }),
  };
}

export default function PlanPage({ loaderData: d }: Route.ComponentProps) {
  const several = new Set(d.plans.map((p) => p.by)).size > 1;
  const only = d.trainers[0];
  return (
    <>
      <PageHead title="Plan" sub={d.plans.length ? several ? `${plural(d.plans.length, "workout")} from your trainers` : `${plural(d.plans.length, "workout")} from ${d.plans[0]!.by}` : undefined} />
      {!d.plans.length && (only
        ? <Card><Empty action={<Link className="btn" to={`/app/messages?with=${only.id}`}>Message {only.first}</Link>}>{only.name} hasn't set a plan for you yet. When they do, you can start each workout from here with the sets filled in.</Empty></Card>
        : <Card><Empty action={<Link className="btn" to="/#trainers">Choose a trainer</Link>}>Plans are set by a trainer. Book a session with one and they can set your workouts here.</Empty></Card>)}
      <div className="c-two c-plans">
        {d.plans.map((p) => (
          <Card key={p.id} title={p.title} aside={d.plans.length > 1 && p.id === d.next ? <em className="pill good">Up next</em> : undefined}>
            <table className="c-table">
              <thead><tr><th>Exercise</th><th>Sets × reps</th><th>Weight</th></tr></thead>
              <tbody>{p.entries.map((e, i) => <tr key={i}><td>{e.exercise}</td><td>{e.sets} × {e.reps}</td><td>{e.kg ? `${e.kg} kg` : "None set"}</td></tr>)}</tbody>
            </table>
            {p.note && <p className="c-quote">{p.note}</p>}
            <div className="c-foot">
              <Link className={`btn${p.id === d.next ? "" : " ghost"}`} to={`/app/log/new?plan=${p.id}`}><Play aria-hidden />Start workout<span className="sr">: {p.title}</span></Link>
              <p className="fine">{several && `${p.by}. `}{p.last ? `Last done: ${p.last}` : "Not done yet"}</p>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
