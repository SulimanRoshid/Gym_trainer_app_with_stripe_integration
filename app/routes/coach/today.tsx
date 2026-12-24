import { useState } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/today";
import { brief, Mark, plural, Reasons, reply, Status, UNKNOWN, useNow, type Brief } from "../../components/coach/bits";
import { Card, Empty, PageHead, Stat } from "../../components/shell";
import { addDays, fullDay, londonDay, shortDay, shortSlot, time, weekday, weekStart } from "../../lib/slots";
import { coachContext } from "../../server/access.server";
import { clients, dayBounds, mark, sessionsBetween, thread, timeOff, today, unmarked, week } from "../../server/coaching.server";

export const meta: Route.MetaFunction = () => [{ title: "Today | gymapp" }];
const AHEAD = 5, PREVIEWS = 5;

export async function loader({ context }: Route.LoaderArgs) {
  const coach = context.get(coachContext), day = londonDay();
  const [all, now, late, thisWeek, soon, off] = await Promise.all([
    clients(coach), today(coach), unmarked(coach), week(coach, weekStart(day)),
    sessionsBetween(coach, dayBounds(addDays(day, 1))[0], dayBounds(addDays(day, AHEAD))[1]), timeOff(coach),
  ]);
  const wrote = all.filter((c) => c.unread);
  const label = (c: { name: string; email: string }) => c.name || c.email;
  const messages = await Promise.all(wrote.slice(0, PREVIEWS).map(async (c) => {
    const last = (await thread(coach.id, c.id)).findLast((m) => !m.from_trainer);
    return { id: c.id, name: label(c), unread: c.unread, body: last?.body.slice(0, 140) ?? "", at: last ? new Date(last.created_at).toISOString() : null };
  }));
  return {
    day, clock: Date.now(), today: now.map(brief), earlier: late.filter((s) => londonDay(s.starts_at) < day).map(brief),
    attention: all.filter((c) => c.attention.length).map((c) => ({ id: c.id, name: label(c), reasons: c.attention })),
    messages, more: wrote.length - messages.length,
    ahead: Array.from({ length: AHEAD }, (_, i) => addDays(day, i + 1)).map((d) => ({ day: d, off: off.includes(d), sessions: soon.filter((s) => londonDay(s.starts_at) === d).map(brief) })),
    stats: { week: thisWeek.length, active: all.filter((c) => c.left > 0 || c.next).length, clients: all.length, unread: all.reduce((n, c) => n + c.unread, 0) },
  };
}
export async function action({ context, request }: Route.ActionArgs) {
  const coach = context.get(coachContext), form = await request.formData();
  if (form.get("intent") !== "mark") return reply(UNKNOWN);
  return reply(await mark(coach, String(form.get("id")), form.get("status")));
}

const Name = ({ s }: { s: Brief }) => (s.client ? <Link to={`/coach/clients/${s.client}`}><b>{s.name}</b></Link> : <b>{s.name}</b>);

export default function Today({ loaderData: d }: Route.ComponentProps) {
  const now = useNow(d.clock);
  // Sessions marked on this visit stay listed, so a slip can be undone.
  const [kept, setKept] = useState(d.earlier), [marks, setMarks] = useState<Record<string, Brief["status"]>>({});
  const fresh = d.earlier.filter((s) => !kept.some((k) => k.id === s.id));
  if (fresh.length) setKept([...kept, ...fresh]);
  const waiting = new Set(d.earlier.map((s) => s.id));
  const earlier = kept.flatMap((s) => (waiting.has(s.id) ? [s] : marks[s.id] ? [{ ...s, status: marks[s.id]! }] : []));
  const next = d.today.find((s) => s.status === "booked" && Date.parse(s.starts_at) > now);
  return (
    <div className="coach">
      <PageHead title={fullDay(d.day)} sub={`${d.today.length ? plural(d.today.length, "session") : "No sessions"} today${next ? `. Next is ${next.name} at ${time(next.starts_at)}` : ""}.`} />
      <div className="stats">
        <Stat label="Sessions this week" value={d.stats.week} />
        <Stat label="Active clients" value={d.stats.active} note={d.stats.clients ? `of ${d.stats.clients}, with sessions left or booked` : undefined} />
        <Stat label="Unread messages" value={d.stats.unread} />
      </div>
      <div className="co-split">
        <div>
          <Card title="Today's sessions" aside={<Link to="/coach/schedule">Schedule</Link>}>
            {d.today.length ? (
              <ul className="rows co-sessions">
                {d.today.map((s) => (
                  <li key={s.id} className={s === next ? "next" : undefined}>
                    <time className="mono" dateTime={s.starts_at}>{time(s.starts_at)}</time>
                    <div className="grow"><Name s={s} />{s === next && <small>Next</small>}</div>
                    {Date.parse(s.starts_at) <= now ? <Mark id={s.id} name={s.name} status={s.status} /> : <Status status={s.status} />}
                  </li>
                ))}
              </ul>
            ) : <Empty>{d.stats.clients ? "Nothing booked today." : "Sessions appear here on the day, once clients book them."}</Empty>}
          </Card>
          {earlier.length > 0 && (
            <Card title="Still to mark" aside={<span>{d.earlier.length ? `${d.earlier.length} left` : "All marked"}</span>}>
              <ul className="rows co-sessions">
                {earlier.map((s) => (
                  <li key={s.id}>
                    <div className="grow"><Name s={s} /><small>{shortSlot(s.starts_at)}</small></div>
                    <Mark id={s.id} name={s.name} status={s.status} onMark={(status) => setMarks((m) => ({ ...m, [s.id]: status }))} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Next few days" className="co-later">
            <ul className="rows co-ahead">
              {d.ahead.map((a) => (
                <li key={a.day}>
                  <span className="date">{weekday(`${a.day}T12:00:00Z`)} <small>{shortDay(a.day)}</small></span>
                  <div className="grow">
                    {a.sessions.map((s) => <p key={s.id}><span className="mono">{time(s.starts_at)}</span> {s.name}</p>)}
                    {!a.sessions.length && !a.off && <p className="dim">Nothing booked</p>}
                    {a.off && <p className="dim">Day off</p>}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div>
          <Card title="Needs attention" aside={d.attention.length ? <span>{plural(d.attention.length, "client")}</span> : undefined}>
            {d.attention.length ? (
              <ul className="rows co-links">
                {d.attention.map((c) => <li key={c.id}><Link to={`/coach/clients/${c.id}`}><b>{c.name}</b><Reasons of={c.reasons} /></Link></li>)}
              </ul>
            ) : <Empty>{d.stats.clients ? "Nobody needs chasing right now." : "Clients show here if they miss a session, run out of sessions or stop logging."}</Empty>}
          </Card>
          <Card title="Unread messages">
            {d.messages.length ? (
              <ul className="rows co-links">
                {d.messages.map((m) => (
                  <li key={m.id}><Link to={`/coach/clients/${m.id}?tab=messages`}><b>{m.name}{m.unread > 1 && <small> {m.unread} new</small>}</b><span className="co-line">{m.body}</span>{m.at && <small>{shortSlot(m.at)}</small>}</Link></li>
                ))}
              </ul>
            ) : <Empty>You're up to date.</Empty>}
            {d.more > 0 && <Link className="link" to="/coach/clients?show=unread">{d.more} more</Link>}
          </Card>
        </div>
      </div>
    </div>
  );
}
