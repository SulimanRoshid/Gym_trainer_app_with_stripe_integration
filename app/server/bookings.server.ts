import { env } from "cloudflare:workers";
import Stripe from "stripe";
import { longDate, offered, time } from "../lib/slots";
import { packName, price, trainer, type Pack, type Trainer } from "../lib/trainers";
import { audit } from "./access.server";
import type { User } from "./session.server";

/** A purchase. The sessions it pays for are appointments. */
export type Booking = {
  id: string; trainer_id: string; user_id: string | null; slot_start: string; pack: Pack; amount: number; email: string | null;
  status: "held" | "paid" | "expired" | "refunding" | "cancelled"; hold_until: number;
  stripe_session: string | null; payment_intent: string | null; created_at: number; paid_at: number | null;
};
export type Appointment = {
  id: string; booking_id: string | null; trainer_id: string; user_id: string | null; starts_at: string;
  status: "held" | "booked" | "completed" | "no_show" | "cancelled"; hold_until: number; created_at: number;
};
// Stripe sessions last at least 30 minutes. The hold outlives the session, so a late payment still has its slot.
const SESSION_MS = 31 * 60_000;
const HOLD_MS = 35 * 60_000;
// Time to confirm an email before payment opens.
const EMAIL_MS = 15 * 60_000;
export const NOTICE_MS = 24 * 3600_000;
export const PACK_DAYS = 90;
const PACK_MS = PACK_DAYS * 86400_000;

const db = () => env.DB;
export const stripe = () => {
  if (!env.STRIPE_SECRET_KEY?.startsWith("sk_test_") && !env.STRIPE_SECRET_KEY?.startsWith("rk_test_"))
    throw new Error("STRIPE_SECRET_KEY must be a test-mode key: this demo sells fictional trainers.");
  return new Stripe(env.STRIPE_SECRET_KEY);
};
export const conflict = (e: unknown) => String(e).includes("UNIQUE constraint failed");
const iso = (ms: number) => new Date(ms).toISOString();

/** Slots a trainer offers, after their own hours and days off. */
async function offers(t: Trainer, now: number) {
  const [hours, off] = await db().batch([
    db().prepare("SELECT week FROM trainer_hours WHERE trainer_id = ?").bind(t.id),
    db().prepare("SELECT day FROM time_off WHERE trainer_id = ?").bind(t.id),
  ]);
  const week = (hours!.results[0] as { week: string } | undefined)?.week;
  return offered(week ? { week: JSON.parse(week) } : t, new Date(now), new Set((off!.results as { day: string }[]).map((r) => r.day)));
}
export async function openSlots(t: Trainer, now = Date.now()) {
  const [all, { results }] = await Promise.all([
    offers(t, now),
    db().prepare("SELECT starts_at FROM appointments WHERE trainer_id = ? AND starts_at > ? AND (status IN ('booked', 'completed', 'no_show') OR (status = 'held' AND hold_until > ?))")
      .bind(t.id, iso(now), now).all<{ starts_at: string }>(),
  ]);
  const taken = new Set(results.map((r) => r.starts_at));
  return all.filter((s) => !taken.has(s));
}
export const nextSlots = async (trainers: Trainer[]) =>
  Object.fromEntries(await Promise.all(trainers.map(async (t) => [t.id, (await openSlots(t))[0] ?? null] as const)));

export const getBooking = (id: string) => db().prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first<Booking>();
export const holding = (b: Booking, now = Date.now()) => b.status === "held" && b.hold_until > now;
export const bookedTrainer = (b: { trainer_id: string }) => trainer(b.trainer_id)!;
/** A booking with an owner is only theirs. Before anyone has signed in to it, its unguessable link is the key. */
export const mayOpen = (b: Booking, user: User | null) => (b.user_id ? b.user_id === user?.id : b.status === "held");

const freeStale = (trainerId: string, slot: string, now: number) =>
  db().prepare("UPDATE appointments SET status = 'cancelled' WHERE trainer_id = ? AND starts_at = ? AND status = 'held' AND hold_until <= ?").bind(trainerId, slot, now);

/** Holds the slot. Returns null when it has gone. Payment only opens once the email is proven, in openPayment. */
export async function startBooking(t: Trainer, pack: Pack, slot: string) {
  const now = Date.now();
  if (!(await offers(t, now)).includes(slot)) return null;
  const id = crypto.randomUUID().replaceAll("-", ""), hold = now + EMAIL_MS;
  try {
    await db().batch([
      freeStale(t.id, slot, now),
      db().prepare("INSERT INTO bookings (id, trainer_id, slot_start, pack, amount, status, hold_until, created_at) VALUES (?, ?, ?, ?, ?, 'held', ?, ?)")
        .bind(id, t.id, slot, pack, price(t, pack), hold, now),
      db().prepare("INSERT INTO appointments (id, booking_id, trainer_id, starts_at, status, hold_until, created_at) VALUES (?, ?, ?, ?, 'held', ?, ?)")
        .bind(crypto.randomUUID(), id, t.id, slot, hold, now),
    ]);
  } catch (e) {
    if (conflict(e)) return null;
    throw e;
  }
  return id;
}

/** Opens the Stripe session for a signed-in user. This is the only place one is created, so an unproven email can't pay. */
export async function openPayment(id: string, user: User, origin: string) {
  const b = await getBooking(id);
  if (!b || user.demo_id || !holding(b) || (b.user_id && b.user_id !== user.id)) return false;
  if (b.stripe_session) return true;
  const now = Date.now(), t = bookedTrainer(b), name = `${packName(b.pack)} with ${t.name}`;
  const session = await stripe().checkout.sessions.create({
    ui_mode: "elements",
    mode: "payment",
    allowed_payment_method_types: ["card", "link"],
    client_reference_id: id,
    customer_email: user.email,
    line_items: [{ quantity: 1, price_data: { currency: "gbp", unit_amount: b.amount, product_data: { name, description: `First session ${longDate(b.slot_start)} at ${time(b.slot_start)}` } } }],
    payment_intent_data: { description: name, metadata: { booking: id } },
    expires_at: Math.floor((now + SESSION_MS) / 1000),
    return_url: `${origin}/booking/${id}`,
  });
  const [saved] = await db().batch([
    db().prepare("UPDATE bookings SET stripe_session = ?, email = ?, user_id = ?, hold_until = ? WHERE id = ? AND status = 'held' AND stripe_session IS NULL")
      .bind(session.id, user.email, user.id, now + HOLD_MS, id),
    db().prepare("UPDATE appointments SET hold_until = ?, user_id = ? WHERE booking_id = ? AND status = 'held'").bind(now + HOLD_MS, user.id, id),
  ]);
  // Two tabs can confirm at once. Only the saved session may be paid.
  if (!saved!.meta.changes) await stripe().checkout.sessions.expire(session.id);
  return true;
}

/** Closes the payment form so a different email can be proven. */
export async function changeEmail(b: Booking) {
  if (b.stripe_session && !(await closeSession(b.stripe_session))) return;
  const hold = Date.now() + EMAIL_MS;
  await db().batch([
    db().prepare("UPDATE bookings SET stripe_session = NULL, email = NULL, user_id = NULL, hold_until = ? WHERE id = ? AND status = 'held' AND stripe_session IS ?").bind(hold, b.id, b.stripe_session),
    db().prepare("UPDATE appointments SET user_id = NULL, hold_until = ? WHERE booking_id = ? AND status = 'held'").bind(hold, b.id),
  ]);
}

/** Records a payment. Safe to call twice, or at the same time, from the webhook and the return page. */
export async function fulfil(sessionId: string) {
  const s = await stripe().checkout.sessions.retrieve(sessionId);
  if (s.payment_status !== "paid" || !s.client_reference_id) return;
  const id = s.client_reference_id, now = Date.now();
  const intent = typeof s.payment_intent === "string" ? s.payment_intent : (s.payment_intent?.id ?? null);
  const [done] = await db().batch([
    db().prepare("UPDATE bookings SET status = 'paid', payment_intent = ?, paid_at = ? WHERE id = ? AND stripe_session = ? AND amount = ? AND paid_at IS NULL").bind(intent, now, id, s.id, s.amount_total),
    // If the hold lapsed and someone else took the time, the session stays unbooked and the client picks another.
    db().prepare("UPDATE appointments SET status = 'booked' WHERE booking_id = ?1 AND status = 'held' AND EXISTS (SELECT 1 FROM bookings WHERE id = ?1 AND status = 'paid')").bind(id),
    db().prepare("INSERT OR IGNORE INTO coaching (trainer_id, user_id, started_at) SELECT trainer_id, user_id, ?2 FROM bookings WHERE id = ?1 AND status = 'paid' AND user_id IS NOT NULL").bind(id, now),
  ]);
  if (!done!.meta.changes && !(await getBooking(id))?.paid_at) console.error("Paid session does not match a booking", s.id);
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
  await db().batch([
    db().prepare("UPDATE appointments SET status = 'cancelled' WHERE booking_id = ? AND status = 'held'").bind(b.id),
    db().prepare("UPDATE bookings SET status = 'expired' WHERE id = ? AND status = 'held'").bind(b.id),
  ]);
}

const SPENT = "('booked', 'completed', 'no_show')";
// A purchase can be refunded in full until a session has happened or is less than 24 hours away.
const UNTOUCHED = "NOT EXISTS (SELECT 1 FROM appointments a WHERE a.booking_id = bookings.id AND (a.status IN ('completed', 'no_show') OR (a.status = 'booked' AND a.starts_at < ?)))";
export async function refundable(b: Booking) {
  if (b.status !== "paid" || !b.payment_intent || b.paid_at! < Date.now() - PACK_MS) return false;
  return !!(await db().prepare(`SELECT 1 FROM bookings WHERE id = ? AND ${UNTOUCHED}`).bind(b.id, iso(Date.now() + NOTICE_MS)).first());
}
/** Full refund, then every booked time reopens. "refunding" stops sessions being booked while Stripe is working. */
export async function cancelPurchase(b: Booking, user: User) {
  if (b.user_id !== user.id || !(await refundable(b))) return false;
  const claim = await db().prepare(`UPDATE bookings SET status = 'refunding' WHERE id = ? AND status = 'paid' AND ${UNTOUCHED}`).bind(b.id, iso(Date.now() + NOTICE_MS)).run();
  if (!claim.meta.changes) return false;
  try {
    await stripe().refunds.create({ payment_intent: b.payment_intent!, reason: "requested_by_customer" }, { idempotencyKey: `refund:${b.id}` });
  } catch (e) {
    await db().prepare("UPDATE bookings SET status = 'paid' WHERE id = ? AND status = 'refunding'").bind(b.id).run();
    throw e;
  }
  await db().batch([
    db().prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").bind(b.id),
    db().prepare("UPDATE appointments SET status = 'cancelled' WHERE booking_id = ? AND status = 'booked'").bind(b.id),
    audit(user.id, "refund", b.id),
  ]);
  return true;
}

export type PackSummary = { id: string; trainer_id: string; pack: Pack; amount: number; paid_at: number; left: number; expires: number };
/** Paid packs, newest first, with how many sessions are still to book. */
export async function packs(userId: string): Promise<PackSummary[]> {
  const { results } = await db().prepare(
    `SELECT b.id, b.trainer_id, b.pack, b.amount, b.paid_at, b.pack - (SELECT COUNT(*) FROM appointments a WHERE a.booking_id = b.id AND a.status IN ${SPENT}) "left" FROM bookings b WHERE b.user_id = ? AND b.status = 'paid' ORDER BY b.paid_at DESC`,
  ).bind(userId).all<Omit<PackSummary, "expires">>();
  return results.map((r) => ({ ...r, expires: r.paid_at + PACK_MS }));
}

/** Books one session from a pack. The count is checked inside the insert, so two tabs can't overspend it. */
export async function bookFromPack(user: User, bookingId: string, slot: string): Promise<string | null> {
  const b = await getBooking(bookingId), now = Date.now();
  if (!b || b.user_id !== user.id || b.status !== "paid") return "That pack can't be used.";
  const t = bookedTrainer(b);
  if (!(await offers(t, now)).includes(slot)) return "That time isn't available. Choose another.";
  if (Date.parse(slot) > b.paid_at! + PACK_MS) return "That's after your pack runs out.";
  try {
    const [, made] = await db().batch([
      freeStale(t.id, slot, now),
      db().prepare(`INSERT INTO appointments (id, booking_id, trainer_id, user_id, starts_at, status, created_at)
        SELECT ?1, b.id, b.trainer_id, b.user_id, ?2, 'booked', ?3 FROM bookings b WHERE b.id = ?4 AND b.user_id = ?5 AND b.status = 'paid'
        AND (SELECT COUNT(*) FROM appointments a WHERE a.booking_id = b.id AND a.status IN ${SPENT}) < b.pack`).bind(crypto.randomUUID(), slot, now, b.id, user.id),
    ]);
    return made!.meta.changes ? null : "You've booked every session in that pack.";
  } catch (e) {
    if (conflict(e)) return "Someone just took that time. Choose another.";
    throw e;
  }
}
export async function moveAppointment(user: User, id: string, slot: string): Promise<string | null> {
  const a = await db().prepare("SELECT a.*, b.paid_at FROM appointments a LEFT JOIN bookings b ON b.id = a.booking_id WHERE a.id = ? AND a.user_id = ?").bind(id, user.id).first<Appointment & { paid_at: number | null }>();
  const now = Date.now();
  if (!a) return "That session can't be found.";
  if (!(await offers(bookedTrainer(a), now)).includes(slot)) return "That time isn't available. Choose another.";
  if (a.paid_at && Date.parse(slot) > a.paid_at + PACK_MS) return "That's after your pack runs out.";
  try {
    const [, moved] = await db().batch([
      freeStale(a.trainer_id, slot, now),
      db().prepare("UPDATE appointments SET starts_at = ?, reminded_at = NULL WHERE id = ? AND user_id = ? AND status = 'booked' AND starts_at >= ?").bind(slot, id, user.id, iso(now + NOTICE_MS)),
    ]);
    return moved!.meta.changes ? null : "Sessions can only be moved up to 24 hours before.";
  } catch (e) {
    if (conflict(e)) return "Someone just took that time. Choose another.";
    throw e;
  }
}
/** Gives the session back to the pack. */
export async function cancelAppointment(user: User, id: string): Promise<string | null> {
  const r = await db().prepare("UPDATE appointments SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'booked' AND starts_at >= ?").bind(id, user.id, iso(Date.now() + NOTICE_MS)).run();
  return r.meta.changes ? null : "Sessions can only be cancelled up to 24 hours before. Message your trainer instead.";
}
export async function appointments(userId: string) {
  const { results } = await db().prepare("SELECT * FROM appointments WHERE user_id = ? AND status IN ('booked', 'completed', 'no_show') ORDER BY starts_at").bind(userId).all<Appointment>();
  const now = iso(Date.now() - 3600_000);
  return { upcoming: results.filter((a) => a.status === "booked" && a.starts_at > now), past: results.filter((a) => a.status !== "booked" || a.starts_at <= now).reverse() };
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
