import { CalendarPlus, Check } from "lucide-react";
import { useEffect, useRef } from "react";
import { data, Form, Link, useNavigation, useRevalidator } from "react-router";
import type { Route } from "./+types/booking";
import { bookedTrainer, cancel, fulfil, getBooking, refundable } from "../server/bookings.server";
import { longDate, time } from "../lib/slots";
import { gbp, packName } from "../lib/trainers";

export const meta: Route.MetaFunction = () => [{ title: "Your booking | gymapp" }];

export async function loader({ params }: Route.LoaderArgs) {
  let b = await getBooking(params.id);
  if (!b) throw data(null, 404);
  if (!b.paid_at && b.stripe_session) {
    await fulfil(b.stripe_session);
    b = (await getBooking(b.id))!;
  }
  const status = b.status === "held" && b.hold_until <= Date.now() ? "expired" : b.status;
  return { id: b.id, status, email: b.email, slot: b.slot_start, pack: b.pack, amount: b.amount, t: bookedTrainer(b), refundable: refundable(b) };
}
export async function action({ params }: Route.ActionArgs) {
  const b = await getBooking(params.id);
  if (!b) throw data(null, 404);
  if (b.status !== "cancelled" && !(await cancel(b))) return data({ error: "This booking can no longer be cancelled online." }, 409);
  return { error: null };
}

const TITLES = { held: "Checking your payment", paid: "You're booked", expired: "This booking wasn't paid", rebook: "Paid, but that time has gone", cancelled: "Booking cancelled" };

export default function BookingPage({ loaderData: b, actionData }: Route.ComponentProps) {
  const { revalidate } = useRevalidator();
  const busy = useNavigation().state !== "idle";
  const ask = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (b.status !== "held") return;
    const i = setInterval(revalidate, 2500);
    return () => clearInterval(i);
  }, [b.status, revalidate]);
  useEffect(() => { if (b.status === "cancelled" || actionData?.error) ask.current?.close(); }, [b.status, actionData]);
  return (
    <div className="wrap done">
      {b.status === "paid" && <span className="tick"><Check aria-hidden /></span>}
      <h1 aria-live="polite">{TITLES[b.status]}</h1>
      {b.status === "paid" && <p className="lead">{b.t.name} will meet you at {b.t.gym}, {b.t.area}. Keep this page's link: it's how you manage your booking.</p>}
      {b.status === "held" && <p className="lead">This page updates by itself. If you haven't paid yet, <Link to={`/checkout/${b.id}`}>go back to checkout</Link>.</p>}
      {b.status === "expired" && <p className="lead">Nothing was charged and the time has been released.</p>}
      {b.status === "rebook" && <p className="lead">Someone else booked the time before your payment arrived. Cancel below for a full refund, then choose another.</p>}
      {b.status === "cancelled" && <p className="lead">We've refunded {gbp(b.amount)} to your card. Stripe refunds usually take 5 to 10 days to show.</p>}
      {actionData?.error && <p className="alert" role="alert">{actionData.error}</p>}
      <dl className="panel facts">
        <div><dt>{b.pack === 1 ? "When" : "First session"}</dt><dd>{longDate(b.slot)}, {time(b.slot)}</dd></div>
        <div><dt>Booked</dt><dd>{packName(b.pack)}</dd></div>
        {b.email && <div><dt>Email</dt><dd>{b.email}</dd></div>}
        <div><dt>{b.status === "cancelled" ? "Refunded" : b.status === "paid" || b.status === "rebook" ? "Paid" : "Price"}</dt><dd>{gbp(b.amount)}</dd></div>
      </dl>
      <div className="acts">
        {b.status === "paid" && <a className="btn" href={`/booking/${b.id}/calendar.ics`}><CalendarPlus aria-hidden />Add to calendar</a>}
        {b.refundable && <button className="btn ghost" onClick={() => ask.current?.showModal()}>Cancel booking</button>}
        {(b.status === "expired" || b.status === "cancelled") && <Link className="btn" to={`/trainers/${b.t.id}`}>Choose another time</Link>}
      </div>
      <dialog ref={ask} aria-labelledby="ask">
        <h2 id="ask">Cancel this booking?</h2>
        <p>You'll get {gbp(b.amount)} back and the time will open up for someone else.</p>
        <Form method="post" className="acts">
          <button className="btn" disabled={busy}>{busy ? "Refunding" : "Cancel and refund"}</button>
          <button type="button" className="btn ghost" onClick={() => ask.current?.close()}>Keep booking</button>
        </Form>
      </dialog>
    </div>
  );
}
