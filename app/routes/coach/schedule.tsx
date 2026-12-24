import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import { Link, useFetcher } from "react-router";
import type { Route } from "./+types/schedule";
import { brief, CancelSession, Confirm, plural, reply, Status, UNKNOWN, useDone, useNow, type Reply } from "../../components/coach/bits";
import { Hours } from "../../components/coach/hours";
import { Card, Empty, PageHead, Problem } from "../../components/shell";
import { addDays, dayNum, fullDay, londonDay, shortDay, shortSlot, time, weekday, weekStart } from "../../lib/slots";
import { coachContext } from "../../server/access.server";
import { addTimeOff, cancelSession, hours, removeTimeOff, saveHours, timeOff, week } from "../../server/coaching.server";

export const meta: Route.MetaFunction = () => [{ title: "Schedule | gymapp" }];

/** A real calendar day, near enough to be worth showing. */
const isDay = (v: string | null): v is string => !!v && /^20[2-4]\d-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

export async function loader({ context, request }: Route.LoaderArgs) {
  const coach = context.get(coachContext), asked = new URL(request.url).searchParams.get("week"), today = londonDay();
  const monday = weekStart(isDay(asked) ? asked : today);
  const [sessions, open, off] = await Promise.all([week(coach, monday), hours(coach), timeOff(coach)]);
  return { today, clock: Date.now(), monday, sessions: sessions.map(brief), hours: open, off };
}
export async function action({ context, request }: Route.ActionArgs) {
  const coach = context.get(coachContext), form = await request.formData(), day = String(form.get("day") ?? "");
  switch (form.get("intent")) {
    case "cancel": return reply(await cancelSession(coach, String(form.get("id"))));
    case "hours": return reply(await saveHours(coach, form));
    case "off": {
      // The message can be a warning about sessions still booked, so ask whether the day was saved.
      const said = await addTimeOff(coach, day);
      return (await timeOff(coach)).includes(day) ? reply(null, said) : reply(said ?? UNKNOWN);
    }
    case "on": await removeTimeOff(coach, day); return reply(null);
    default: return reply(UNKNOWN);
  }
}

export default function Schedule({ loaderData: d }: Route.ComponentProps) {
  const now = useNow(d.clock), sunday = addDays(d.monday, 6), current = weekStart(d.today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(d.monday, i));
  const to = (n: number) => (addDays(d.monday, n) === current ? "?" : `?week=${addDays(d.monday, n)}`);
  return (
    <div className="coach">
      <PageHead title="Schedule" sub={`${shortDay(d.monday)} to ${shortDay(sunday)} ${sunday.slice(0, 4)}. ${d.sessions.length ? plural(d.sessions.length, "session") : "No sessions"}.`}>
        {d.monday !== current && <Link className="btn small ghost" to="?" preventScrollReset>This week</Link>}
        <Link className="btn small ghost co-icon" to={to(-7)} aria-label="Previous week" title="Previous week" preventScrollReset><ChevronLeft aria-hidden /></Link>
        <Link className="btn small ghost co-icon" to={to(7)} aria-label="Next week" title="Next week" preventScrollReset><ChevronRight aria-hidden /></Link>
      </PageHead>
      <ol className="co-week" key={d.monday}>
        {days.map((day) => {
          const list = d.sessions.filter((s) => londonDay(s.starts_at) === day), noon = `${day}T12:00:00Z`;
          return (
            <li key={day} className={`${day === d.today ? "today" : ""}${list.length ? "" : " free"}`}>
              <h2><span className="sr">{fullDay(day)}</span><span aria-hidden>{weekday(noon)} <b>{dayNum(noon)}</b></span>{day === d.today && <small>Today</small>}</h2>
              <div>
                {d.off.includes(day) && <span className="pill">Day off</span>}
                {list.map((s) => {
                  const started = Date.parse(s.starts_at) <= now;
                  return (
                    <article key={s.id} className={started ? "past" : undefined}>
                      <time className="mono" dateTime={s.starts_at}>{time(s.starts_at)}</time>
                      {s.client ? <Link to={`/coach/clients/${s.client}`}>{s.name}</Link> : <span>{s.name}</span>}
                      {!started ? <CancelSession id={s.id} name={s.name} when={shortSlot(s.starts_at)} />
                        : s.status === "booked" ? <span className="pill warn">Not marked</span> : <Status status={s.status} />}
                    </article>
                  );
                })}
                {!list.length && !d.off.includes(day) && <p className="dim">Nothing booked</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <Hours week={d.hours} />
      <DaysOff off={d.off} today={d.today} />
    </div>
  );
}

function DaysOff({ off, today }: { off: string[]; today: string }) {
  const f = useFetcher<Reply>(), form = useRef<HTMLFormElement>(null), busy = f.state !== "idle";
  useDone(f, () => form.current?.reset());
  return (
    <Card title="Days off" aside={off.length ? <span>{plural(off.length, "day")}</span> : undefined}>
      <p className="dim co-hint">Nobody can book you on a day off. Sessions already booked stay until you cancel them. Everyone is closed on 25 and 26 December and 1 January.</p>
      <f.Form method="post" ref={form} className="co-inline">
        <input type="hidden" name="intent" value="off" />
        <label className="field"><span>Add a day off</span><input type="date" name="day" min={today} max={addDays(today, 366)} required /></label>
        <button className="btn small ghost" disabled={busy}>{busy ? "Saving" : "Add day off"}</button>
      </f.Form>
      {!busy && <Problem>{f.data?.error}</Problem>}
      {!busy && f.data?.note && <p className="co-note" role="status">{f.data.note} Go to that day in the schedule above if you need to cancel.</p>}
      {off.length ? (
        <ul className="rows">
          {off.map((day) => (
            <li key={day}>
              <div><b>{fullDay(day)}</b><small>{day.slice(0, 4)}. <Link className="co-under" to={`?week=${weekStart(day)}`}>See that week</Link></small></div>
              <Confirm label={`Remove ${fullDay(day)}`} title="Work this day after all?" body={`Clients will be able to book you on ${fullDay(day)} again, at your usual hours.`} yes="Remove day off" fields={{ intent: "on", day }}>Remove</Confirm>
            </li>
          ))}
        </ul>
      ) : <Empty>No days off planned.</Empty>}
    </Card>
  );
}
