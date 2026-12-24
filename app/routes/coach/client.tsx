import { ArrowLeft, Check, Lock, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useFetcher } from "react-router";
import type { Route } from "./+types/client";
import { CancelSession, Confirm, dated, Mark, plural, Reasons, reply, UNKNOWN, useDone, useNow, type Reply } from "../../components/coach/bits";
import { PlanCard, PlanEditor, planView } from "../../components/coach/plans";
import { Bars, Line } from "../../components/charts";
import { Card, Empty, PageHead, Problem, Stat } from "../../components/shell";
import { londonDay, shortDay, shortSlot } from "../../lib/slots";
import { setText, strength, tracked, weekly } from "../../lib/training";
import { clientOf, coachContext, type Client, type Coach } from "../../server/access.server";
import { addNote, assign, cancelSession, clientLog, clientPlans, clients, clientSessions, deleteNote, deletePlan, mark, notes, readThread, savePlan, send, templates, thread } from "../../server/coaching.server";

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `${loaderData?.name ?? "Client not found"} | gymapp` }];

const TABS = { overview: "Overview", training: "Training", plan: "Plan", messages: "Messages", notes: "Notes" };
type Tab = keyof typeof TABS;
const WEEKS = 12, RECENT = 10;
const stamp = (ms: number) => new Date(ms).toISOString();

async function training(coach: Coach, client: Client) {
  const log = await clientLog(coach, client);
  if (!log) return null;
  return {
    goal: client.weekly_goal,
    weeks: weekly(log.workouts, londonDay(), WEEKS, () => 1).map(({ week, value }) => ({ week, value })),
    lifts: tracked(log.workouts).map((exercise) => ({ exercise, points: strength(log.workouts, exercise) })),
    weights: log.weights,
    recent: log.workouts.slice(0, RECENT).map(({ id, day, title, entries, minutes, effort, note }) => ({ id, day, title, minutes, effort, note, entries: entries.map((e) => ({ exercise: e.exercise, sets: e.sets.map(setText) })) })),
    total: log.workouts.length,
  };
}
async function overview(coach: Coach, client: Client) {
  const [all, log] = await Promise.all([clientSessions(coach, client), clientLog(coach, client)]);
  return {
    sessions: all.map(({ id, starts_at, status }) => ({ id, starts_at, status })),
    goals: log && log.goals.map(({ id, title, due, done_at }) => ({ id, title, due, done: done_at ? londonDay(done_at) : null })),
  };
}

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const coach = context.get(coachContext), client = await clientOf(coach, params.id);
  const asked = new URL(request.url).searchParams.get("tab") ?? "", tab: Tab = Object.hasOwn(TABS, asked) ? (asked as Tab) : "overview";
  const on = <T,>(t: Tab, get: () => Promise<T>) => (tab === t ? get() : null);
  const [all, over, train, plan, messages, own] = await Promise.all([
    clients(coach),
    on("overview", () => overview(coach, client)),
    on("training", () => training(coach, client)),
    on("plan", async () => ({ plans: (await clientPlans(coach, client)).map(planView), templates: (await templates(coach)).map(({ id, title }) => ({ id, title })) })),
    on("messages", async () => (await thread(coach.id, client.id)).map((m) => ({ id: m.id, mine: m.from_trainer === 1, body: m.body, at: stamp(m.created_at) }))),
    on("notes", async () => (await notes(coach, client)).map((n) => ({ id: n.id, body: n.body, at: stamp(n.created_at) }))),
  ]);
  const row = all.find((c) => c.id === client.id);
  return {
    tab, clock: Date.now(), id: client.id, name: client.name || client.email, since: londonDay(client.since),
    left: row?.left ?? 0, next: row?.next ?? null, unread: row?.unread ?? 0, attention: row?.attention ?? [],
    overview: over, training: train, plan, messages, notes: own,
  };
}

export async function action({ context, params, request }: Route.ActionArgs) {
  const coach = context.get(coachContext), client = await clientOf(coach, params.id);
  const form = await request.formData(), get = (k: string) => String(form.get(k) ?? "");
  switch (get("intent")) {
    case "mark": return reply(await mark(coach, get("id"), form.get("status")));
    case "cancel": return reply(await cancelSession(coach, get("id")));
    case "save": return reply(await savePlan(coach, form, client, get("plan") || undefined));
    case "delete": await deletePlan(coach, get("plan"), client); return reply(null);
    case "assign": return reply(get("template") ? await assign(coach, client, get("template")) : "Choose a template first.");
    case "send": return reply(await send(coach.id, client.id, true, form));
    case "read": await readThread(coach.id, client.id, true); return reply(null);
    case "note": return reply(await addNote(coach, client, form));
    case "unnote": await deleteNote(coach, client, get("note")); return reply(null);
    default: return reply(UNKNOWN);
  }
}

type D = Route.ComponentProps["loaderData"];
type Part<K extends keyof D> = NonNullable<D[K]>;

export default function ClientPage({ loaderData: d }: Route.ComponentProps) {
  return (
    <div className="coach" key={d.id}>
      <Link to="/coach/clients" className="back"><ArrowLeft aria-hidden />All clients</Link>
      <PageHead title={d.name} />
      <div className="stats">
        <Stat label="Sessions left" value={d.left} note="still to book" />
        <Stat label="Next session" value={d.next ? shortSlot(d.next) : "None booked"} />
        <Stat label="Client since" value={dated(d.since)} />
      </div>
      <nav className="co-tabs" aria-label={`Sections for ${d.name}`}>
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Link key={t} to={t === "overview" ? "?" : `?tab=${t}`} aria-current={d.tab === t ? "page" : undefined} preventScrollReset replace>
            {TABS[t]}{t === "messages" && d.unread > 0 && <em aria-label={`${d.unread} unread`}>{d.unread}</em>}
          </Link>
        ))}
      </nav>
      {d.overview && <Overview d={d} o={d.overview} />}
      {d.tab === "training" && (d.training ? <Training t={d.training} name={d.name} /> : <Private name={d.name} />)}
      {d.plan && <PlanTab p={d.plan} name={d.name} />}
      {d.messages && <Messages list={d.messages} unread={d.unread} name={d.name} />}
      {d.notes && <Notes list={d.notes} name={d.name} />}
    </div>
  );
}

const Private = ({ name }: { name: string }) => (
  <Card title="Training log">
    <div className="co-private"><Lock aria-hidden /><p><b>{name} hasn't shared their training log with you.</b> Only they can turn sharing on. You could send them a message to ask.</p></div>
    <Link className="btn small ghost co-fit" to="?tab=messages">Write a message</Link>
  </Card>
);

const FIRST = 8;
function Overview({ d, o }: { d: D; o: Part<"overview"> }) {
  const now = useNow(d.clock), [all, setAll] = useState(false);
  const ahead = o.sessions.filter((s) => s.status === "booked" && Date.parse(s.starts_at) > now).reverse();
  const past = o.sessions.filter((s) => Date.parse(s.starts_at) <= now);
  return (
    <div className="co-split">
      <div>
        <Card title="Coming up">
          {ahead.length ? (
            <ul className="rows">
              {ahead.map((s) => <li key={s.id}><b>{shortSlot(s.starts_at)}</b><CancelSession id={s.id} name={d.name} when={shortSlot(s.starts_at)} /></li>)}
            </ul>
          ) : <Empty>{d.left ? `Nothing booked. ${d.name} has ${plural(d.left, "session")} left to book.` : "Nothing booked."}</Empty>}
        </Card>
        <Card title="Past sessions" aside={past.length ? <span>{plural(past.filter((s) => s.status === "completed").length, "session")} done</span> : undefined}>
          {past.length ? <>
            <ul className="rows co-sessions">
              {(all ? past : past.slice(0, FIRST)).map((s) => <li key={s.id}><span className="grow">{shortSlot(s.starts_at)}</span><Mark id={s.id} name={shortSlot(s.starts_at)} status={s.status} /></li>)}
            </ul>
            {past.length > FIRST && !all && <button type="button" className="btn small ghost co-fit" onClick={() => setAll(true)}>Show all {past.length}</button>}
          </> : <Empty>No sessions yet. They'll be listed here afterwards, so you can mark who turned up.</Empty>}
        </Card>
      </div>
      <div>
        <Card title="Needs attention">
          {d.attention.length ? <Reasons of={d.attention} /> : <Empty>Nothing to chase.</Empty>}
        </Card>
        <Card title="Goals">
          {!o.goals ? <Empty>{d.name} hasn't shared their training log, which includes their goals. Only they can turn sharing on.</Empty>
            : o.goals.length ? (
              <ul className="rows">
                {o.goals.map((g) => (
                  <li key={g.id}><div><b>{g.title}</b>{!g.done && g.due && <small>By {dated(g.due)}</small>}{g.done && <small>Reached {dated(g.done)}</small>}</div>{g.done ? <span className="pill good"><Check aria-hidden />Reached</span> : <span className="pill">In progress</span>}</li>
                ))}
              </ul>
            ) : <Empty>No goals set yet.</Empty>}
        </Card>
      </div>
    </div>
  );
}

const dayNumber = (day: string) => Date.parse(day) / 86400_000;
function Training({ t, name }: { t: Part<"training">; name: string }) {
  const [pick, setPick] = useState(t.lifts[0]?.exercise ?? "");
  const lift = t.lifts.find((l) => l.exercise === pick) ?? t.lifts[0], best = lift && Math.max(...lift.points.map((p) => p.value));
  if (!t.total && !t.weights.length) return <Card title="Training log"><Empty>{name} is sharing their log but hasn't added anything yet.</Empty></Card>;
  return (
    <>
      <Card title="Workouts a week" aside={<span>Last {WEEKS} weeks</span>}>
        <Bars label="Workouts" goal={t.goal} data={t.weeks.map((w) => ({ label: shortDay(w.week), name: `Week of ${shortDay(w.week)}`, value: w.value }))} />
      </Card>
      <div className="two">
        <Card title="Estimated one-rep max">
          {lift ? <>
            <div className="co-pick">
              <label className="field"><span>Exercise</span><select value={lift.exercise} onChange={(e) => setPick(e.target.value)}>{t.lifts.map((l) => <option key={l.exercise}>{l.exercise}</option>)}</select></label>
              <p><small>Best</small><b className="mono">{best} kg</b></p>
            </div>
            <Line key={lift.exercise} label={`${lift.exercise}, estimated one-rep max`} unit="kg" x={lift.points.map((p) => dayNumber(p.day))} data={lift.points.map((p) => ({ label: shortDay(p.day), name: dated(p.day), value: p.value }))} />
            <p className="fine">Worked out from sets of ten reps or fewer.</p>
          </> : <Empty>This needs the same exercise logged with a weight in at least two workouts.</Empty>}
        </Card>
        <Card title="Body weight">
          {t.weights.length ? <Line label="Body weight" unit="kg" x={t.weights.map((w) => dayNumber(w.day))} data={t.weights.map((w) => ({ label: shortDay(w.day), name: dated(w.day), value: w.kg }))} />
            : <Empty>{name} hasn't logged a body weight.</Empty>}
        </Card>
      </div>
      <Card title="Recent workouts" aside={t.total > RECENT ? <span>Latest {RECENT}</span> : undefined}>
        {t.recent.length ? (
          <ul className="co-log">
            {t.recent.map((w) => (
              <li key={w.id}>
                <div><h3>{w.title}</h3><p className="dim">{[shortDay(w.day), w.minutes && `${w.minutes} minutes`, w.effort && `effort ${w.effort} of 10`].filter(Boolean).join(", ")}</p></div>
                <div>
                  {w.entries.map((e, i) => <p key={i}><b>{e.exercise}</b> <span className="mono">{e.sets.map((s, n) => <span key={n}>{s}</span>)}</span></p>)}
                  {w.note && <p className="co-said">{w.note}</p>}
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty>No workouts logged yet.</Empty>}
      </Card>
    </>
  );
}

function PlanTab({ p, name }: { p: Part<"plan">; name: string }) {
  const [adding, setAdding] = useState(false), f = useFetcher<Reply>(), form = useRef<HTMLFormElement>(null), busy = f.state !== "idle";
  useDone(f, () => form.current?.reset());
  return (
    <>
      <Card title="Add a workout">
        {p.templates.length ? (
          <f.Form method="post" ref={form} className="co-inline">
            <input type="hidden" name="intent" value="assign" />
            <label className="field"><span>From your templates</span>
              <select name="template" required defaultValue=""><option value="" disabled>Choose one</option>{p.templates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>
            </label>
            <button className="btn small" disabled={busy}>{busy ? "Adding" : "Add to plan"}</button>
            <button type="button" className="btn small ghost" onClick={() => setAdding(true)} disabled={adding}><Plus aria-hidden />Write a new one</button>
          </f.Form>
        ) : (
          <Empty action={<button type="button" className="btn small" onClick={() => setAdding(true)} disabled={adding}><Plus aria-hidden />Write a workout</button>}>
            Write one just for {name}, or <Link to="/coach/plans">make a template</Link> you can reuse.
          </Empty>
        )}
        {!busy && <Problem>{f.data?.error}</Problem>}
        <p className="sr" role="status">{!busy && f.data && !f.data.error ? "Added to the plan." : ""}</p>
      </Card>
      {adding && <PlanEditor heading={`New workout for ${name}`} onClose={() => setAdding(false)} />}
      {p.plans.length ? <div className="two">{p.plans.map((x) => <PlanCard key={x.id} plan={x} about={`${name} won't see this workout any more. Workouts they've already logged stay.`} />)}</div>
        : !adding && <section className="panel card-block"><Empty>{name} has no plan yet. Anything you add shows up in their dashboard straight away.</Empty></section>}
    </>
  );
}

function Messages({ list, unread, name }: { list: Part<"messages">; unread: number; name: string }) {
  const f = useFetcher<Reply>(), seen = useFetcher<Reply>(), form = useRef<HTMLFormElement>(null), log = useRef<HTMLDivElement>(null);
  const busy = f.state !== "idle", latest = list.at(-1)?.id;
  useDone(f, () => { form.current?.reset(); form.current?.querySelector("textarea")?.focus(); });
  // Reading is a post, so opening a link early or in the background never marks anything as read.
  const { submit } = seen;
  useEffect(() => { if (unread) void submit({ intent: "read" }, { method: "post" }); }, [unread, latest, submit]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [latest]);
  return (
    <Card title="Messages">
      {list.length ? (
        <div ref={log} className="co-thread" role="log" aria-label={`Conversation with ${name}`} tabIndex={0}>
          {list.map((m) => <div key={m.id} className={m.mine ? "mine" : undefined}><p>{m.body}</p><small>{m.mine ? "You" : name}, <time dateTime={m.at}>{shortSlot(m.at)}</time></small></div>)}
        </div>
      ) : <Empty>No messages yet. {name} will see what you send in their dashboard.</Empty>}
      <f.Form method="post" ref={form} className="co-stack">
        <input type="hidden" name="intent" value="send" />
        <label className="field"><span>Message to {name}</span><textarea name="body" rows={3} maxLength={2000} required /></label>
        {!busy && <Problem>{f.data?.error}</Problem>}
        <button className="btn small co-fit" disabled={busy}>{busy ? "Sending" : "Send message"}</button>
      </f.Form>
    </Card>
  );
}

function Notes({ list, name }: { list: Part<"notes">; name: string }) {
  const f = useFetcher<Reply>(), form = useRef<HTMLFormElement>(null), busy = f.state !== "idle";
  useDone(f, () => form.current?.reset());
  return (
    <Card title="Your notes">
      <p className="dim co-hint">{name} can't see these notes in the app. They are included if {name} asks for a copy of their data, so write them with that in mind.</p>
      <f.Form method="post" ref={form} className="co-stack">
        <input type="hidden" name="intent" value="note" />
        <label className="field"><span>New note</span><textarea name="body" rows={3} maxLength={2000} required /></label>
        {!busy && <Problem>{f.data?.error}</Problem>}
        <button className="btn small co-fit" disabled={busy}>{busy ? "Saving" : "Save note"}</button>
      </f.Form>
      {list.length ? (
        <ul className="rows co-notes">
          {list.map((n) => (
            <li key={n.id}>
              <div><p>{n.body}</p><small>{shortSlot(n.at)}</small></div>
              <Confirm label={`Delete the note from ${shortSlot(n.at)}`} title="Delete this note?" body="It can't be brought back." yes="Delete note" fields={{ intent: "unnote", note: n.id }}>Delete</Confirm>
            </li>
          ))}
        </ul>
      ) : <Empty>No notes yet. Use them for injuries, preferences and what to try next time.</Empty>}
    </Card>
  );
}
