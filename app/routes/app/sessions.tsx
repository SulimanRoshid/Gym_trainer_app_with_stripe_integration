import { CalendarPlus, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { data, Link, useFetcher, useSearchParams } from "react-router";
import type { Route } from "./+types/sessions";
import { dated, iso, plural, when, who } from "../../components/client/format";
import { keep } from "../../components/client/keep";
import { Modal, SlotPicker, type Result } from "../../components/client/parts";
import { Card, Empty, PageHead, Problem } from "../../components/shell";
import { londonDay, longDate, shortSlot, time } from "../../lib/slots";
import { gbp, listed, packName, trainer } from "../../lib/trainers";
import { clientContext } from "../../server/access.server";
import { appointments, bookFromPack, cancelAppointment, moveAppointment, NOTICE_MS, openSlots, packs } from "../../server/bookings.server";

export const meta: Route.MetaFunction = () => [{ title: "Sessions | gymapp" }];

export async function loader({ context }: Route.LoaderArgs) {
  const { user } = context.get(clientContext);
  const now = Date.now(), today = londonDay();
  const [bought, { upcoming, past }] = await Promise.all([packs(user.id), appointments(user.id)]);
  const ends = new Map(bought.map((p) => [p.id, iso(p.expires)]));
  const changeable = upcoming.filter((a) => Date.parse(a.starts_at) >= now + NOTICE_MS);
  // The pack that runs out first is offered first.
  const usable = bought.filter((p) => p.left > 0 && p.expires > now).sort((a, b) => a.expires - b.expires);
  const listing = [...usable, ...bought.filter((p) => !usable.includes(p))];
  const ids = [...new Set([...usable, ...changeable].map((x) => x.trainer_id))];
  const open = Object.fromEntries(await Promise.all(ids.map(async (id) => { const t = trainer(id); return [id, t ? await openSlots(t) : []] as const; })));
  const until = (id: string, end: string | undefined) => (open[id] ?? []).filter((s) => !end || s <= end);
  return {
    today, receipts: !user.demo_id, soon: iso(now + NOTICE_MS),
    packs: listing.map((p) => ({
      id: p.id, name: packName(p.pack), who: who(p.trainer_id), left: p.left, price: gbp(p.amount), usable: usable.includes(p), again: !!listed(p.trainer_id),
      ends: dated(londonDay(p.expires), today), over: p.expires <= now, slots: usable.includes(p) ? until(p.trainer_id, iso(p.expires)) : [],
    })),
    upcoming: upcoming.map((a) => {
      const end = a.booking_id ? ends.get(a.booking_id) : undefined, can = changeable.includes(a);
      return { id: a.id, at: a.starts_at, when: when(a.starts_at, today), who: who(a.trainer_id), can, started: Date.parse(a.starts_at) <= now, ends: end ? dated(londonDay(end), today) : null, slots: can ? until(a.trainer_id, end) : [] };
    }),
    past: past.map((a) => ({ id: a.id, day: dated(londonDay(a.starts_at), today), long: longDate(a.starts_at), time: time(a.starts_at), who: who(a.trainer_id).name, status: a.status })),
  };
}
export async function action({ context, request }: Route.ActionArgs) {
  const { user } = context.get(clientContext);
  const form = await request.formData(), id = String(form.get("id")), slot = String(form.get("slot"));
  const run = { book: () => bookFromPack(user, id, slot), move: () => moveAppointment(user, id, slot), cancel: () => cancelAppointment(user, id) }[String(form.get("intent"))];
  if (!run) throw data(null, 400);
  const error = await run();
  if (error) return data<Result>({ error }, 409);
  return data<Result>({ ok: form.get("intent") === "cancel" ? "Session cancelled. You can book it again for another time." : `${form.get("intent") === "move" ? "Moved to" : "Booked for"} ${shortSlot(slot)}.` });
}
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => keep(() => serverAction());

type Data = Route.ComponentProps["loaderData"];
export default function SessionsPage({ loaderData: d }: Route.ComponentProps) {
  const [params, setParams] = useSearchParams();
  // The home page links here with ?book=, which opens the picker on arrival.
  const [book, setBook] = useState(params.get("book"));
  const [move, setMove] = useState<string | null>(null);
  const [cancel, setCancel] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  // The request lives here, not in the dialogs: the session or pack a dialog is about can be gone by the time it answers.
  const [turn, setTurn] = useState(0);
  const f = useFetcher<Result>({ key: `sessions-${turn}` });
  const usable = d.packs.filter((p) => p.usable), moving = d.upcoming.find((a) => a.can && a.id === move);
  const booking = book !== null && usable.length > 0;
  const close = () => { setBook(null); setMove(null); setCancel(null); if (params.has("book")) setParams({}, { replace: true, preventScrollReset: true }); };
  const start = () => { setDone(null); setTurn(turn + 1); };
  useEffect(() => { if (f.state === "idle" && f.data?.ok) { setDone(f.data.ok); close(); } }, [f.state, f.data]);
  const cancelling = d.upcoming.find((a) => a.id === cancel);
  const left = usable.reduce((n, p) => n + p.left, 0);
  return (
    <>
      <PageHead title="Sessions" sub={left ? `${plural(left, "session")} left to book` : undefined}>
        {usable.length > 0 && <button type="button" className="btn" onClick={() => { start(); setBook(usable[0]!.id); }}><CalendarPlus aria-hidden />Book a session</button>}
      </PageHead>
      {done && <p className="c-ok" role="status"><Check aria-hidden />{done}</p>}

      <Card title="Coming up">
        {!d.upcoming.length && <Empty action={!usable.length ? <Link className="btn" to="/#trainers">Choose a trainer</Link> : undefined}>{usable.length ? "Nothing booked. You have sessions left, so choose a time." : "Nothing booked. Choose a trainer to book your first session, or a pack of 5 or 10."}</Empty>}
        <ul className="rows c-sessions">
          {d.upcoming.map((a) => (
            <li key={a.id}>
              <div className="c-what"><b>{a.when}</b><small>{a.who.name}{a.who.place && `. ${a.who.place}`}</small>
                {!a.can && <small>{a.started ? "Under way." : <>Less than 24 hours away, so it can't be moved or cancelled here. <Link className="link" to={`/app/messages?with=${a.who.id}`}>Message {a.who.first}</Link> if you can't make it.</>}</small>}
              </div>
              {a.can && <div className="acts"><button type="button" className="btn ghost small" onClick={() => { start(); setMove(a.id); }} aria-label={`Move ${a.when}`}>Move</button><button type="button" className="btn ghost small" onClick={() => { start(); setCancel(a.id); }} aria-label={`Cancel ${a.when}`}>Cancel</button></div>}
            </li>
          ))}
        </ul>
        {d.upcoming.some((a) => a.can) && <p className="fine">You can move or cancel a session until 24 hours before it starts.</p>}
      </Card>

      <div className="two">
        <Card title="Your packs">
          {!d.packs.length && <Empty>Packs you buy show here, with the sessions you have left.</Empty>}
          <ul className="rows c-packs">
            {d.packs.map((p) => (
              <li key={p.id} className={p.usable ? undefined : "spent"}>
                <div className="c-what"><b>{p.name} with {p.who.name}</b>
                  <small>{p.left === 0 ? "All booked or used" : p.over ? `${plural(p.left, "session")} not used by ${p.ends}` : `${p.left} left, use by ${p.ends}`}</small>
                  {d.receipts && <small><Link className="link" to={`/booking/${p.id}`}>Receipt and refund<span className="sr">: {p.name}, {p.price}</span></Link></small>}
                </div>
                {p.usable ? <button type="button" className="btn ghost small" onClick={() => { start(); setBook(p.id); }} aria-label={`Book from ${p.name} with ${p.who.name}`}>Book</button>
                  : p.again && <Link className="btn ghost small" to={`/trainers/${p.who.id}`}>Buy again</Link>}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Past sessions">
          {!d.past.length && <Empty>Sessions move here once they've happened.</Empty>}
          <ul className="rows">
            {d.past.slice(0, all ? undefined : 6).map((a) => (
              <li key={a.id}><div><b>{a.day}, {a.time}</b><small>{a.who}</small></div>
                <span className={`pill${a.status === "completed" ? " good" : a.status === "no_show" ? " bad" : ""}`}>{a.status === "completed" ? "Done" : a.status === "no_show" ? "Missed" : "Not marked yet"}</span></li>
            ))}
          </ul>
          {!all && d.past.length > 6 && <button type="button" className="link c-left" onClick={() => setAll(true)}>Show all {d.past.length}</button>}
        </Card>
      </div>

      <Modal wide open={booking} onClose={close} title="Book a session"><Choose d={d} pack={book!} f={f} /></Modal>
      <Modal wide open={!!moving} onClose={close} title="Move your session">{moving && <Move a={moving} soon={d.soon} f={f} />}</Modal>
      <Modal open={!!cancelling} onClose={() => setCancel(null)} title="Cancel this session?">{cancelling && <Cancel a={cancelling} f={f} onKeep={() => setCancel(null)} />}</Modal>
    </>
  );
}

type Sender = ReturnType<typeof useFetcher<Result>>;
const Late = ({ slot, soon }: { slot: string | null; soon: string }) => (slot && slot < soon ? <p className="fine">This is less than 24 hours away, so you won't be able to move or cancel it.</p> : null);

function Choose({ d, pack, f }: { d: Data; pack: string; f: Sender }) {
  const usable = d.packs.filter((p) => p.usable);
  const [id, setId] = useState(usable.some((p) => p.id === pack) ? pack : usable[0]!.id);
  const [slot, setSlot] = useState<string | null>(null);
  const p = usable.find((x) => x.id === id) ?? usable[0]!, open = slot && p.slots.includes(slot) ? slot : null;
  return (
    <f.Form method="post" className="c-choose">
      <input type="hidden" name="intent" value="book" />
      {usable.length > 1
        ? <label className="field"><span>Pack</span><select name="id" value={p.id} onChange={(e) => { setId(e.target.value); setSlot(null); }}>{usable.map((x) => <option key={x.id} value={x.id}>{x.name} with {x.who.name}, {x.left} left</option>)}</select></label>
        : <input type="hidden" name="id" value={p.id} />}
      <p className="dim">{usable.length > 1 ? "" : `${p.who.name}. `}{p.who.place && `${p.who.place}. `}{p.left} left, use by {p.ends}.</p>
      {p.slots.length ? <SlotPicker key={p.id} slots={p.slots} slot={open} onPick={setSlot} /> : <p className="dim">{p.who.first} has no free times in the next two weeks that fit this pack. Check back tomorrow, or send a message.</p>}
      <Late slot={open} soon={d.soon} />
      <Problem>{f.state === "idle" ? f.data?.error : null}</Problem>
      <button className="btn wide" disabled={!open || f.state !== "idle"}>{f.state !== "idle" ? "Booking" : open ? `Book ${shortSlot(open)}` : "Choose a time"}</button>
    </f.Form>
  );
}
function Move({ a, soon, f }: { a: Data["upcoming"][number]; soon: string; f: Sender }) {
  const [slot, setSlot] = useState<string | null>(null);
  const open = slot && a.slots.includes(slot) ? slot : null;
  return (
    <f.Form method="post" className="c-choose">
      <input type="hidden" name="intent" value="move" /><input type="hidden" name="id" value={a.id} />
      <p className="dim">Now: {a.when} with {a.who.name}.{a.ends && ` Choose a time up to ${a.ends}, when your pack ends.`}</p>
      {a.slots.length ? <SlotPicker slots={a.slots} slot={open} onPick={setSlot} /> : <p className="dim">{a.who.first} has no other free times in the next two weeks. You can keep this one, or send a message.</p>}
      <Late slot={open} soon={soon} />
      <Problem>{f.state === "idle" ? f.data?.error : null}</Problem>
      <button className="btn wide" disabled={!open || f.state !== "idle"}>{f.state !== "idle" ? "Moving" : open ? `Move to ${shortSlot(open)}` : "Choose a time"}</button>
    </f.Form>
  );
}
function Cancel({ a, f, onKeep }: { a: Data["upcoming"][number]; f: Sender; onKeep: () => void }) {
  return (
    <f.Form method="post">
      <input type="hidden" name="intent" value="cancel" /><input type="hidden" name="id" value={a.id} />
      <p>{a.when} with {a.who.name}. You can book it again for another time{a.ends && `, up to ${a.ends}`}.</p>
      <Problem>{f.state === "idle" ? f.data?.error : null}</Problem>
      <div className="acts"><button className="btn bad" disabled={f.state !== "idle"}>{f.state !== "idle" ? "Cancelling" : "Cancel session"}</button><button type="button" className="btn ghost" onClick={onKeep}>Keep it</button></div>
    </f.Form>
  );
}
