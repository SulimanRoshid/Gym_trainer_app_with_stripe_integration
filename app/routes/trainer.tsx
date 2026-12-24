import { ArrowLeft, Check } from "lucide-react";
import { useMemo, useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";
import { env } from "cloudflare:workers";
import type { Route } from "./+types/trainer";
import { openPayment, openSlots, startBooking } from "../server/bookings.server";
import { signedIn } from "../server/email.server";
import { dayKey, dayNum, month, shortSlot, time, weekday } from "../lib/slots";
import { gbp, PACKS, isPack, packName, price, trainer, type Pack } from "../lib/trainers";

export const meta: Route.MetaFunction = ({ loaderData }) =>
  loaderData ? [{ title: `${loaderData.t.name}, ${loaderData.t.focus} | gymapp` }, { name: "description", content: loaderData.t.bio }] : [{ title: "Trainer not found | gymapp" }];

export async function loader({ params }: Route.LoaderArgs) {
  const t = trainer(params.id);
  if (!t) throw data(null, 404);
  return { t, slots: await openSlots(t) };
}

export async function action({ params, request }: Route.ActionArgs) {
  const t = trainer(params.id);
  if (!t) throw data(null, 404);
  const { success } = await env.BOOK_LIMIT.limit({ key: request.headers.get("cf-connecting-ip") ?? "local" });
  if (!success) return data({ error: "That's a lot of attempts. Wait a minute, then try again." }, 429);
  const form = await request.formData();
  const pack = Number(form.get("pack"));
  if (!isPack(pack)) throw data(null, 400);
  const id = await startBooking(t, pack, String(form.get("slot")));
  if (!id) return data({ error: "Someone just took that time. Please choose another." }, 409);
  const email = await signedIn(request);
  if (email) await openPayment(id, email, new URL(request.url).origin);
  return redirect(`/checkout/${id}`);
}

export default function TrainerPage({ loaderData: { t, slots }, actionData }: Route.ComponentProps) {
  const days = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of slots) m.set(dayKey(s), [...(m.get(dayKey(s)) ?? []), s]);
    return [...m.values()];
  }, [slots]);
  const [pack, setPack] = useState<Pack>(1);
  const [day, setDay] = useState(0);
  const [slot, setSlot] = useState<string | null>(null);
  const busy = useNavigation().state !== "idle";
  const open = slot && slots.includes(slot) ? slot : null;
  const total = price(t, pack);
  return (
    <div className="wrap profile">
      <Link to="/#trainers" className="back"><ArrowLeft aria-hidden />All trainers</Link>
      <div className="cols">
        <section className="who">
          <div className="shot"><img src={t.img} alt="" width={960} height={1200} /><span className="tag">{t.tier}</span></div>
          <h1>{t.name}</h1>
          <p className="sub">{t.focus}. {t.gym}, {t.area}. {t.years} years coaching.</p>
          <p className="bio">{t.bio}</p>
          <h2>How sessions run</h2>
          <ul className="ticks">{t.approach.map((a) => <li key={a}><Check aria-hidden />{a}</li>)}</ul>
          <h2>Training</h2>
          <ul className="ticks">{t.training.map((a) => <li key={a}><Check aria-hidden />{a}</li>)}</ul>
          <p className="fine">Sample profile for this demo.</p>
        </section>

        <Form method="post" className="booker">
          {actionData?.error && <p className="alert" role="alert">{actionData.error}</p>}
          <fieldset>
            <legend>Sessions</legend>
            <div className="packs">
              {PACKS.map((p) => (
                <label key={p}>
                  <input type="radio" name="pack" value={p} checked={pack === p} onChange={() => setPack(p)} />
                  <span><b>{packName(p)}</b><small>{p === 1 ? "60 minutes" : `${gbp(price(t, p) / p)} each, use within 90 days`}</small></span>
                  <strong>{gbp(price(t, p))}</strong>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{pack === 1 ? "Time" : "First session"}</legend>
            {days.length === 0 ? <p className="fine">Fully booked for the next two weeks.</p> : <>
              <div className="days" role="group" aria-label="Day">
                {days.map((d, i) => (
                  <button type="button" key={d[0]} aria-pressed={day === i} onClick={() => { setDay(i); setSlot(null); }}>
                    <small>{weekday(d[0]!)}</small><b>{dayNum(d[0]!)}</b><small>{month(d[0]!)}</small>
                  </button>
                ))}
              </div>
              <div className="times">
                {(days[day] ?? days[0]!).map((s) => (
                  <label key={s}><input type="radio" name="slot" value={s} required checked={open === s} onChange={() => setSlot(s)} /><span>{time(s)}</span></label>
                ))}
              </div>
            </>}
          </fieldset>
          <div className="bar">
            <p><b key={total} className="roll">{gbp(total)}</b><small aria-live="polite">{open ? shortSlot(open) : "Choose a time"}</small></p>
            <button className="btn" disabled={!open || busy}>{busy ? "One moment" : "Continue"}</button>
          </div>
          <p className="fine">{pack === 1 ? "" : "Arrange the rest with your trainer at your first session. "}Cancel for a full refund up to 24 hours before your {pack === 1 ? "session" : "first session"}.</p>
        </Form>
      </div>
    </div>
  );
}
