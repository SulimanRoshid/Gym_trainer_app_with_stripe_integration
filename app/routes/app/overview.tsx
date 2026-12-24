import { Play } from "lucide-react";
import { Link } from "react-router";
import type { Route } from "./+types/overview";
import { draftKey, useUnfinished } from "../../components/client/draft";
import { dated, dayName, iso, nextPlan, plural, trainingDays, when, who } from "../../components/client/format";
import { Todo } from "../../components/client/todo";
import { Bars } from "../../components/charts";
import { Card, PageHead, Stat } from "../../components/shell";
import { fullDay, londonDay, shortDay, shortSlot, weekStart } from "../../lib/slots";
import { packName } from "../../lib/trainers";
import { streak, weekly } from "../../lib/training";
import { clientContext } from "../../server/access.server";
import { appointments, packs } from "../../server/bookings.server";
import { thread } from "../../server/coaching.server";
import { dueToday, myPlans, myTrainers, reminders, workouts } from "../../server/training.server";

export const meta: Route.MetaFunction = () => [{ title: "Home | gymapp" }];

export async function loader({ context }: Route.LoaderArgs) {
  const { user } = context.get(clientContext);
  const today = londonDay(), now = Date.now(), goal = user.weekly_goal;
  const [logs, plans, mine, { upcoming }, bought, all] = await Promise.all([workouts(user.id), myPlans(user.id), myTrainers(user.id), appointments(user.id), packs(user.id), reminders(user.id)]);
  const unread = (await Promise.all(mine.filter((t) => t.unread).map(async (t) => {
    const m = (await thread(t.trainer_id, user.id)).findLast((x) => x.from_trainer && !x.read_at);
    return m ? { with: t.trainer_id, from: who(t.trainer_id), body: m.body, ms: m.created_at } : null;
  }))).filter((m) => !!m).sort((a, b) => b.ms - a.ms)[0];
  const plan = nextPlan(plans, logs), next = upcoming[0], usable = bought.filter((p) => p.left > 0 && p.expires > now).sort((a, b) => a.expires - b.expires);
  const chart = weekly(trainingDays(logs), today, 8, () => 1), week = chart.at(-1)!.value;
  return {
    today, draft: draftKey(user.id), goal, week, streak: streak(logs, today, goal), trainers: mine.length > 0,
    trained: logs[0]?.day === today, last: logs[0] ? { title: logs[0].title, day: dayName(logs[0].day, today) } : null,
    plan: plan && { id: plan.id, title: plan.title, entries: plan.entries, note: plan.note, by: who(plan.trainer_id).name },
    next: next ? { when: when(next.starts_at, today), who: who(next.trainer_id) } : null,
    later: upcoming.slice(1, 3).map((a) => when(a.starts_at, today)),
    packs: usable.map((p) => ({ id: p.id, name: packName(p.pack), of: p.pack, who: who(p.trainer_id).name, left: p.left, ends: dated(londonDay(p.expires), today), soon: p.expires < now + 14 * 86400_000 })),
    due: dueToday(all, today).map((r) => ({ id: r.id, title: r.title, at: r.at, done: r.done })),
    chart: chart.map((c) => ({ label: shortDay(c.week), name: c.week === weekStart(today) ? "This week" : `Week of ${shortDay(c.week)}`, value: c.value })),
    message: unread ? { with: unread.with, from: unread.from, body: unread.body, at: iso(unread.ms) } : null,
  };
}

export default function Overview({ loaderData: d }: Route.ComponentProps) {
  const unfinished = useUnfinished(d.draft);
  const fresh = !d.last && !d.trainers;
  return (
    <>
      <PageHead title={fresh ? "Start training" : "Today"} sub={fullDay(d.today)} />

      {fresh ? (
        <div className="c-two">
          <Card title="Log your first workout" className="c-first">
            <p className="dim">Add what you lifted, set by set. Next time your last numbers are there to beat, and your trends build up from here.</p>
            <Link className="btn" to={unfinished?.to ?? "/app/log/new"}>{unfinished ? "Continue workout" : "Log a workout"}</Link>
          </Card>
          <Card title="Train with someone" className="c-first">
            <p className="dim">Pick a trainer, book a time and pay for one session or a pack. They can set your plan and answer your messages here.</p>
            <Link className="btn ghost" to="/#trainers">Choose a trainer</Link>
          </Card>
          <Card title="Set your week" className="c-first">
            <p className="dim">Your goal is {plural(d.goal, "day")} a week. Change it to something you can keep up.</p>
            <Link className="btn ghost" to="/app/account">Change your goal</Link>
          </Card>
          <Card title="Remember the small things" className="c-first">
            <p className="dim">Set reminders for the days you train, and tick them off here.</p>
            <Link className="btn ghost" to="/app/reminders">Add a reminder</Link>
          </Card>
        </div>
      ) : (
        <>
          <div className="c-top">
            <section className="panel card-block c-lead">
              {d.plan ? <>
                <div><h2>{d.plan.title}</h2><p className="dim">{unfinished ? `You have an unfinished workout: ${unfinished.from}.` : d.trained ? "You've trained today. This is next when you're ready." : `Next in your plan from ${d.plan.by}.`}</p></div>
                <ul>{d.plan.entries.map((e, i) => <li key={i}><span>{e.exercise}</span><b>{e.sets} × {e.reps}{e.kg ? ` at ${e.kg} kg` : ""}</b></li>)}</ul>
                <div className="acts"><Link className="btn" to={unfinished?.to ?? `/app/log/new?plan=${d.plan.id}`}><Play aria-hidden />{unfinished ? "Continue workout" : "Start workout"}</Link>{!unfinished && <Link className="btn ghost" to="/app/log/new">Log something else</Link>}</div>
              </> : <>
                <div><h2>{d.trained ? "You've trained today" : "Ready to train?"}</h2><p className="dim">{d.trainers ? "There's no plan set for you yet, so log whatever you do." : "Your last sets are ready to repeat."}</p></div>
                <Link className="btn" to={unfinished?.to ?? "/app/log/new"}>{unfinished ? "Continue workout" : "Log workout"}</Link>
              </>}
            </section>
            <Card title="Next session" className="c-side" aside={d.next && <Link to="/app/sessions">Manage</Link>}>
                {d.next ? <div className="c-next"><b>{d.next.when}</b><small>{d.next.who.name}{d.next.who.place && `. ${d.next.who.place}`}</small>{d.later.length > 0 && <p className="dim">Then {d.later.join(", then ")}</p>}</div>
                : <p className="dim">{d.packs.length ? "Nothing booked yet." : <>Nothing booked. <Link className="link" to="/#trainers">Choose a trainer</Link></>}</p>}
              {d.packs.length > 0 && <ul>
                {d.packs.map((p) => (
                  <li key={p.id} className="c-pack">
                    <div><b>{plural(p.left, "session")} left</b><small>{p.name} with {p.who}. {p.soon ? <em>Use by {p.ends}</em> : `Use by ${p.ends}`}</small></div>
                    <Link className="btn ghost small" to={`/app/sessions?book=${p.id}`}>Book<span className="sr"> from {p.name} with {p.who}</span></Link>
                  </li>
                ))}
              </ul>}
            </Card>
          </div>
          <div className="stats c-stats">
            <Stat label="This week" value={`${d.week} of ${d.goal}`} note={d.week >= d.goal ? "Days trained. Goal met" : `${plural(d.goal - d.week, "more day")} to hit your goal`} />
            <Stat label="Streak" value={plural(d.streak, "week")} note={d.streak ? "In a row at your goal" : "Hit your goal this week to start one"} />
            {d.last && <Stat label="Last workout" value={d.last.day} note={d.last.title} />}
          </div>
          <div className="two">
            {d.due.length > 0 && <Card title="Reminders" aside={<Link to="/app/reminders">Manage</Link>}><Todo list={d.due} /></Card>}
            {d.last && <Card title="Training days per week" aside={<Link to="/app/trends">All trends</Link>}><Bars data={d.chart} goal={d.goal} label="Training days per week" height={170} /></Card>}
          </div>
          {d.message && (
            <Card title={`New message from ${d.message.from.name}`} aside={<span>{shortSlot(d.message.at)}</span>}>
              <p className="c-quote">{d.message.body}</p>
              <Link className="btn ghost small c-left" to={`/app/messages?with=${d.message.with}`}>Read and reply</Link>
            </Card>
          )}
        </>
      )}
      {fresh && d.due.length > 0 && <Card title="Today's reminders"><Todo list={d.due} /></Card>}
    </>
  );
}
