import { env } from "cloudflare:workers";
import Stripe from "stripe";
import { longDate, offered, time } from "../lib/slots";
import { packName, price, trainer, type Pack, type Trainer } from "../lib/trainers";

export type Booking = {
  id: string; trainer_id: string; slot_start: string; pack: Pack; amount: number; email: string | null;
  status: "held" | "paid" | "expired" | "rebook" | "cancelled"; hold_until: number;
  stripe_session: string | null; payment_intent: string | null; created_at: number; paid_at: number | null;
};
// Stripe sessions last at least 30 minutes. The hold outlives the session, so a late payment still has its slot.
const SESSION_MS = 31 * 60_000;
const HOLD_MS = 35 * 60_000;
// Time to confirm an email before payment opens.
const EMAIL_MS = 15 * 60_000;
export const REFUND_NOTICE_MS = 24 * 3600_000;

const db = () => env.DB;
export const stripe = () => {
  if (!env.STRIPE_SECRET_KEY?.startsWith("sk_test_") && !env.STRIPE_SECRET_KEY?.startsWith("rk_test_"))
    throw new Error("STRIPE_SECRET_KEY must be a test-mode key: this demo sells fictional trainers.");
  return new Stripe(env.STRIPE_SECRET_KEY);
};
const conflict = (e: unknown) => String(e).includes("UNIQUE constraint failed");

/** Slots nobody has paid for or is currently paying for. */
export async function openSlots(t: Trainer, now = Date.now()) {
  const { results } = await db()
    .prepare("SELECT slot_start FROM bookings WHERE trainer_id = ? AND (status = 'paid' OR (status = 'held' AND hold_until > ?))")
    .bind(t.id, now).all<{ slot_start: string }>();
  const taken = new Set(results.map((r) => r.slot_start));
  return offered(t, new Date(now)).filter((s) => !taken.has(s));
}

/** The next open slot for each trainer, in one query. */
export async function nextSlots(trainers: Trainer[], now = Date.now()) {
  const { results } = await db()
    .prepare("SELECT trainer_id, slot_start FROM bookings WHERE slot_start > ?2 AND (status = 'paid' OR (status = 'held' AND hold_until > ?1))")
    .bind(now, new Date(now).toISOString()).all<{ trainer_id: string; slot_start: string }>();
  const taken = new Set(results.map((r) => r.trainer_id + r.slot_start));
  return Object.fromEntries(trainers.map((t) => [t.id, offered(t, new Date(now)).find((s) => !taken.has(t.id + s)) ?? null]));
}

export const getBooking = (id: string) => db().prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first<Booking>();

/** Holds the slot. Returns null when it has gone. Payment only opens once the email is proven, in openPayment. */
export async function startBooking(t: Trainer, pack: Pack, slot: string) {
  const now = Date.now();
  if (!offered(t, new Date(now)).includes(slot)) return null;
  const id = crypto.randomUUID().replaceAll("-", "");
  const amount = price(t, pack);
  try {
    await db().batch([
      db().prepare("UPDATE bookings SET status = 'expired' WHERE trainer_id = ? AND slot_start = ? AND status = 'held' AND hold_until <= ?").bind(t.id, slot, now),
      db().prepare("INSERT INTO bookings (id, trainer_id, slot_start, pack, amount, status, hold_until, created_at) VALUES (?, ?, ?, ?, ?, 'held', ?, ?)")
        .bind(id, t.id, slot, pack, amount, now + EMAIL_MS, now),
    ]);
  } catch (e) {
    if (conflict(e)) return null;
    throw e;
  }
  return id;
}

export const holding = (b: Booking, now = Date.now()) => b.status === "held" && b.hold_until > now;

/** Opens the Stripe session for a proven email. This is the only place one is created, so an unproven email can't pay. */
export async function openPayment(id: string, email: string, origin: string) {
  const b = await getBooking(id);
  if (!b || !holding(b)) return false;
  if (b.stripe_session) return true;
  const now = Date.now(), t = bookedTrainer(b), name = `${packName(b.pack)} with ${t.name}`;
  const session = await stripe().checkout.sessions.create({
    ui_mode: "elements",
    mode: "payment",
    allowed_payment_method_types: ["card", "link"],
    client_reference_id: id,
    customer_email: email,
    line_items: [{ quantity: 1, price_data: { currency: "gbp", unit_amount: b.amount, product_data: { name, description: `First session ${longDate(b.slot_start)} at ${time(b.slot_start)}` } } }],
    payment_intent_data: { description: name, metadata: { booking: id } },
    expires_at: Math.floor((now + SESSION_MS) / 1000),
    return_url: `${origin}/booking/${id}`,
  });
  const saved = await db().prepare("UPDATE bookings SET stripe_session = ?, email = ?, hold_until = ? WHERE id = ? AND status = 'held' AND stripe_session IS NULL")
    .bind(session.id, email, now + HOLD_MS, id).run();
  // Two tabs can confirm at once. Only the saved session may be paid.
  if (!saved.meta.changes) await stripe().checkout.sessions.expire(session.id);
  return true;
}

/** Closes the payment form so a different email can be proven. */
export async function changeEmail(b: Booking) {
  if (b.stripe_session && !(await closeSession(b.stripe_session))) return;
  await db().prepare("UPDATE bookings SET stripe_session = NULL, email = NULL, hold_until = ? WHERE id = ? AND status = 'held' AND stripe_session IS ?")
    .bind(Date.now() + EMAIL_MS, b.id, b.stripe_session).run();
}

/** Records a payment. Safe to call twice, or at the same time, from the webhook and the return page. */
export async function fulfil(sessionId: string) {
  const s = await stripe().checkout.sessions.retrieve(sessionId);
  if (s.payment_status !== "paid" || !s.client_reference_id) return;
  const intent = typeof s.payment_intent === "string" ? s.payment_intent : (s.payment_intent?.id ?? null);
  const mark = (status: "paid" | "rebook") =>
    db().prepare("UPDATE bookings SET status = ?, email = COALESCE(email, ?), payment_intent = ?, paid_at = ? WHERE id = ? AND stripe_session = ? AND amount = ? AND paid_at IS NULL")
      .bind(status, s.customer_details?.email ?? null, intent, Date.now(), s.client_reference_id, s.id, s.amount_total).run();
  let done;
  try {
    done = await mark("paid");
  } catch (e) {
    if (!conflict(e)) throw e;
    done = await mark("rebook");
  }
  if (!done.meta.changes) {
    const b = await getBooking(s.client_reference_id);
    if (!b?.paid_at) console.error("Paid session does not match a booking", s.id);
  }
}

/** False means the session had already been paid, and the booking has been updated to say so. */
async function closeSession(id: string) {
  try {
    await stripe().checkout.sessions.expire(id);
  } catch (e) {
    const s = await stripe().checkout.sessions.retrieve(id);
    if (s.status === "complete") {
      await fulfil(id);
      return false;
    }
    if (s.status !== "expired") throw e;
  }
  return true;
}

/** Gives the slot back when someone leaves checkout. Closing the session first means it can't be paid afterwards. */
export async function release(b: Booking) {
  if (b.status !== "held" || (b.stripe_session && !(await closeSession(b.stripe_session)))) return;
  await db().prepare("UPDATE bookings SET status = 'expired' WHERE id = ? AND status = 'held'").bind(b.id).run();
}

export const refundable = (b: Booking, now = Date.now()) =>
  b.status === "rebook" || (b.status === "paid" && Date.parse(b.slot_start) - now >= REFUND_NOTICE_MS);

/** Full refund, then the slot reopens. The idempotency key means a double click refunds once. */
export async function cancel(b: Booking) {
  if (!refundable(b) || !b.payment_intent) return false;
  await stripe().refunds.create({ payment_intent: b.payment_intent, reason: "requested_by_customer" }, { idempotencyKey: `refund:${b.id}` });
  await db().prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").bind(b.id).run();
  return true;
}

export async function webhook(request: Request) {
  const sig = request.headers.get("stripe-signature");
  if (!sig) return new Response("Missing signature", { status: 400 });
  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(await request.text(), sig, env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return new Response("Bad signature", { status: 400 });
  }
  // Errors past this point return a 500, so Stripe tries again.
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded")
    await fulfil(event.data.object.id);
  return new Response("ok");
}
export const bookedTrainer = (b: Booking) => trainer(b.trainer_id)!;
