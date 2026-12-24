import { CalendarPlus, Check } from "lucide-react";
import { useEffect, useRef } from "react";
import { data, Form, Link, useNavigation, useRevalidator } from "react-router";
import type { Route } from "./+types/booking";
import { requireUser } from "../server/access.server";
import { appointments, bookedTrainer, cancelPurchase, fulfil, getBooking, mayOpen, refundable } from "../server/bookings.server";
import { currentUser } from "../server/session.server";
import { longDate, time } from "../lib/slots";
import { gbp, packName } from "../lib/trainers";

export const meta: Route.MetaFunction = () => [{ title: "Your booking | gymapp" }];

export async function loader({ params, request }: Route.LoaderArgs) {
  let b = await getBooking(params.id);
  if (!b) throw data(null, 404);
  if (!mayOpen(b, await currentUser(request))) {
    // Signed out: let them sign in and come back. Signed in as someone else: it doesn't exist.
    await requireUser(request);
    throw data(null, 404);
  }
  if (!b.paid_at && b.stripe_session) {
    await fulfil(b.stripe_session);
    b = (await getBooking(b.id))!;
  }
  const status = b.status === "held" && b.hold_until <= Date.now() ? "expired" : b.status;
  const booked = b.user_id ? (await appointments(b.user_id)).upcoming.find((a) => a.booking_id === b.id) : undefined;
  return { id: b.id, status, email: b.email, slot: booked?.starts_at ?? b.slot_start, booked: !!booked, pack: b.pack, amount: b.amount, t: bookedTrainer(b), refundable: await refundable(b) };
}
export async function action({ params, request }: Route.ActionArgs) {
  const { user } = await requireUser(request);
  const b = await getBooking(params.id);
  if (!b || b.user_id !== user.id) throw data(null, 404);
  if (b.status !== "cancelled" && !(await cancelPurchase(b, user))) return data({ error: "This booking can no longer be refunded online. Message your trainer instead." }, 409);
  return { error: null };
}

const TITLES = { held: "Checking your payment", paid: "You're booked", expired: "This booking wasn't paid", refunding: "Refunding your booking", cancelled: "Booking cancelled" };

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
      <h1 aria-live="polite">{b.status === "paid" && !b.booked ? "You've paid" : TITLES[b.status]}</h1>
      {b.status === "paid" && b.booked && <p className="lead">{b.t.name} will meet you at {b.t.gym}, {b.t.area}. {b.pack > 1 ? "Book the rest of your sessions from your dashboard." : "You can move or cancel it from your dashboard."}</p>}
      {b.status === "paid" && !b.booked && <p className="lead">Nothing is booked on this purchase right now. Choose a time from your dashboard.</p>}
      {b.status === "refunding" && <p className="lead">Stripe is processing your refund. Refresh this page in a minute.</p>}
      {b.status === "held" && <p className="lead">This page updates by itself. If you haven't paid yet, <Link to={`/checkout/${b.id}`}>go back to checkout</Link>.</p>}
      {b.status === "expired" && <p className="lead">Nothing was charged and the time has been released.</p>}
      {b.status === "cancelled" && <p className="lead">We've refunded {gbp(b.amount)} to your card. Stripe refunds usually take 5 to 10 days to show.</p>}
      {actionData?.error && <p className="alert" role="alert">{actionData.error}</p>}
      <dl className="panel facts">
        {(b.booked || b.status !== "paid") && <div><dt>{b.pack === 1 ? "When" : "Next session"}</dt><dd>{longDate(b.slot)}, {time(b.slot)}</dd></div>}
        <div><dt>Booked</dt><dd>{packName(b.pack)}</dd></div>
        {b.email && <div><dt>Email</dt><dd>{b.email}</dd></div>}
        <div><dt>{b.status === "cancelled" ? "Refunded" : b.status === "paid" ? "Paid" : "Price"}</dt><dd>{gbp(b.amount)}</dd></div>
      </dl>
      <div className="acts">
        {b.status === "paid" && <Link className="btn" to="/app/sessions">{b.booked ? "Go to your dashboard" : "Choose a time"}</Link>}
        {b.status === "paid" && b.booked && <a className="btn ghost" href={`/booking/${b.id}/calendar.ics`}><CalendarPlus aria-hidden />Add to calendar</a>}
        {b.refundable && <button className="btn ghost" onClick={() => ask.current?.showModal()}>Cancel booking</button>}
        {(b.status === "expired" || b.status === "cancelled") && <Link className="btn" to={`/trainers/${b.t.id}`}>Choose another time</Link>}
      </div>
      <dialog ref={ask} aria-labelledby="ask">
        <h2 id="ask">Cancel this booking?</h2>
        <p>You'll get {gbp(b.amount)} back, and every session on it will be cancelled.</p>
        <Form method="post" className="acts">
          <button className="btn" disabled={busy}>{busy ? "Refunding" : "Cancel and refund"}</button>
          <button type="button" className="btn ghost" onClick={() => ask.current?.close()}>Keep booking</button>
        </Form>
      </dialog>
    </div>
  );
}
