/** The trainer's side. Every function takes a Coach from the guard, and every query is limited to that trainer. */
import { env } from "cloudflare:workers";
import { addDays, isDay, london, londonDay, longDate, time } from "../lib/slots";
import { readPlan, type Plan } from "../lib/training";
import { audit, type Client, type Coach } from "./access.server";
import type { Appointment } from "./bookings.server";
import { notify } from "./email.server";
import { text, workouts } from "./training.server";

const db = () => env.DB;
const DAY = 86400_000;
export const dayBounds = (day: string) => {
  const at = (d: string) => { const [y, m, n] = d.split("-").map(Number); return london(y!, m!, n!, 0).toISOString(); };
  return [at(day), at(addDays(day, 1))] as const;
};

export type Session = Appointment & { client_name: string; client_email: string };
/** Sessions between two instants, earliest first. */
export async function sessionsBetween(coach: Coach, from: string, to: string) {
  const { results } = await db().prepare(
    "SELECT a.*, COALESCE(u.name, '') client_name, COALESCE(u.email, '') client_email FROM appointments a LEFT JOIN users u ON u.id = a.user_id WHERE a.trainer_id = ? AND a.starts_at >= ? AND a.starts_at < ? AND a.status IN ('booked', 'completed', 'no_show') ORDER BY a.starts_at",
  ).bind(coach.id, from, to).all<Session>();
  return results;
}
export const today = (coach: Coach) => sessionsBetween(coach, ...dayBounds(londonDay()));
/** Seven days from a Monday. */
export const week = (coach: Coach, monday: string) => sessionsBetween(coach, dayBounds(monday)[0], dayBounds(addDays(monday, 6))[1]);

/** Past sessions nobody has marked yet. */
export async function unmarked(coach: Coach) {
  return (await sessionsBetween(coach, new Date(Date.now() - 30 * DAY).toISOString(), new Date(Date.now() - 3600_000).toISOString())).filter((s) => s.status === "booked");
}
export async function mark(coach: Coach, id: string, status: unknown): Promise<string | null> {
  if (status !== "completed" && status !== "no_show" && status !== "booked") return "Choose done or no-show.";
  const r = await db().prepare("UPDATE appointments SET status = ? WHERE id = ? AND trainer_id = ? AND status IN ('booked', 'completed', 'no_show') AND starts_at <= ?").bind(status, id, coach.id, new Date().toISOString()).run();
  return r.meta.changes ? null : "You can mark a session once it has started.";
}
/** A trainer can cancel at any notice. The session goes back in the client's pack, and they're told by message and email. */
export async function cancelSession(coach: Coach, id: string): Promise<string | null> {
  const now = Date.now();
  const a = await db().prepare("UPDATE appointments SET status = 'cancelled' WHERE id = ? AND trainer_id = ? AND status = 'booked' AND starts_at > ? RETURNING user_id, starts_at")
    .bind(id, coach.id, new Date(now).toISOString()).first<{ user_id: string | null; starts_at: string }>();
  if (!a) return "That session can't be cancelled.";
  await audit(coach.user.id, "trainer-cancelled", id).run();
  if (!a.user_id) return null;
  const said = `I've had to cancel our session on ${longDate(a.starts_at)} at ${time(a.starts_at)}. It's back in your pack, so you can choose another time.`;
  await db().prepare("INSERT INTO messages (id, trainer_id, user_id, from_trainer, body, created_at) VALUES (?, ?, ?, 1, ?, ?)").bind(crypto.randomUUID(), coach.id, a.user_id, said, now).run();
  const u = await db().prepare("SELECT email FROM users WHERE id = ? AND demo_id IS NULL").bind(a.user_id).first<{ email: string }>();
  if (u) await notify(u.email, "Your training session was cancelled", `${coach.trainer.name}: ${said}`);
  return null;
}

export type ClientRow = {
  id: string; name: string; email: string; share: boolean; since: number; left: number; next: string | null; last: string | null;
  /** Newest logged workout. Null when there isn't one, or the client isn't sharing. */
  last_workout: string | null; unread: number; attention: string[];
};
export async function clients(coach: Coach): Promise<ClientRow[]> {
  const now = new Date().toISOString();
  const { results } = await db().prepare(
    `SELECT u.id, u.name, u.email, c.share, c.started_at since,
      COALESCE((SELECT SUM(b.pack - (SELECT COUNT(*) FROM appointments a WHERE a.booking_id = b.id AND a.status IN ('booked', 'completed', 'no_show'))) FROM bookings b WHERE b.user_id = u.id AND b.trainer_id = c.trainer_id AND b.status = 'paid' AND b.paid_at > ?3), 0) "left",
      (SELECT MIN(a.starts_at) FROM appointments a WHERE a.user_id = u.id AND a.trainer_id = c.trainer_id AND a.status = 'booked' AND a.starts_at > ?2) next,
      (SELECT MAX(a.starts_at) FROM appointments a WHERE a.user_id = u.id AND a.trainer_id = c.trainer_id AND a.status = 'completed') last,
      (SELECT MAX(a.starts_at) FROM appointments a WHERE a.user_id = u.id AND a.trainer_id = c.trainer_id AND a.status = 'no_show') missed,
      CASE WHEN c.share = 1 THEN (SELECT MAX(w.day) FROM workouts w WHERE w.user_id = u.id) END last_workout,
      (SELECT COUNT(*) FROM messages m WHERE m.trainer_id = c.trainer_id AND m.user_id = u.id AND m.from_trainer = 0 AND m.read_at IS NULL) unread
    FROM coaching c JOIN users u ON u.id = c.user_id WHERE c.trainer_id = ?1 ORDER BY u.name, u.email`,
  ).bind(coach.id, now, Date.now() - 90 * DAY).all<Omit<ClientRow, "share" | "attention"> & { share: number; missed: string | null }>();
  const fortnight = londonDay(Date.now() - 14 * DAY);
  return results.map(({ missed, ...r }) => {
    const attention: string[] = [];
    if (missed && missed > new Date(Date.now() - 14 * DAY).toISOString()) attention.push("Missed a session");
    if (r.left > 0 && !r.next) attention.push(`${r.left} ${r.left === 1 ? "session" : "sessions"} left, none booked`);
    else if (r.left === 0 && !r.next) attention.push("No sessions left");
    if (r.share && r.since < Date.now() - 14 * DAY && (!r.last_workout || r.last_workout < fortnight)) attention.push("No workout logged for two weeks");
    return { ...r, share: !!r.share, attention };
  });
}

/** The client's training log, or null while they aren't sharing it. */
export async function clientLog(coach: Coach, client: Client) {
  if (!client.share) return null;
  // Asked again here so the answer never depends on an older read.
  const ok = await db().prepare("SELECT 1 FROM coaching WHERE trainer_id = ? AND user_id = ? AND share = 1").bind(coach.id, client.id).first();
  if (!ok) return null;
  const [logs, w, g] = await Promise.all([
    workouts(client.id, 200),
    db().prepare("SELECT day, kg FROM weights WHERE user_id = ? ORDER BY day").bind(client.id).all<{ day: string; kg: number }>(),
    db().prepare("SELECT id, title, due, done_at, created_at FROM goals WHERE user_id = ? ORDER BY done_at IS NOT NULL, due").bind(client.id).all<{ id: string; title: string; due: string | null; done_at: number | null; created_at: number }>(),
  ]);
  return { workouts: logs, weights: w.results, goals: g.results };
}
export async function clientSessions(coach: Coach, client: Client) {
  const { results } = await db().prepare("SELECT * FROM appointments WHERE trainer_id = ? AND user_id = ? AND status IN ('booked', 'completed', 'no_show') ORDER BY starts_at DESC LIMIT 60").bind(coach.id, client.id).all<Appointment>();
  return results;
}

export type Note = { id: string; body: string; created_at: number };
export const notes = async (coach: Coach, client: Client) => (await db().prepare("SELECT id, body, created_at FROM notes WHERE trainer_id = ? AND user_id = ? ORDER BY created_at DESC").bind(coach.id, client.id).all<Note>()).results;
export async function addNote(coach: Coach, client: Client, form: FormData): Promise<string | null> {
  const body = text(form.get("body"), 2000);
  if (!body) return "Write a note first.";
  await db().prepare("INSERT INTO notes (id, trainer_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), coach.id, client.id, body, Date.now()).run();
  return null;
}
export const deleteNote = (coach: Coach, client: Client, id: string) => db().prepare("DELETE FROM notes WHERE id = ? AND trainer_id = ? AND user_id = ?").bind(id, coach.id, client.id).run();

const parse = (r: Plan) => ({ ...r, entries: JSON.parse(r.entries as unknown as string) }) as Plan;
export const templates = async (coach: Coach) => (await db().prepare("SELECT id, user_id, title, entries, note, created_at FROM plans WHERE trainer_id = ? AND user_id IS NULL ORDER BY title").bind(coach.id).all<Plan>()).results.map(parse);
export const clientPlans = async (coach: Coach, client: Client) => (await db().prepare("SELECT id, user_id, title, entries, note, created_at FROM plans WHERE trainer_id = ? AND user_id = ? ORDER BY created_at DESC").bind(coach.id, client.id).all<Plan>()).results.map(parse);
/** Form fields: title, note, entries (JSON of PlanEntry). With a client it is set for them; without, it is a template. */
export async function savePlan(coach: Coach, form: FormData, client?: Client, id?: string): Promise<string | null> {
  const title = text(form.get("title"), 80), note = text(form.get("note"), 1000), entries = readPlan(form.get("entries"));
  if (!title) return "Name the workout.";
  if (!entries) return "Add at least one exercise. Sets go from 1 to 15, reps from 1 to 500 and weights up to 600 kg.";
  if (id) {
    const r = await db().prepare("UPDATE plans SET title = ?, note = ?, entries = ? WHERE id = ? AND trainer_id = ? AND user_id IS ?").bind(title, note, JSON.stringify(entries), id, coach.id, client?.id ?? null).run();
    return r.meta.changes ? null : "That workout can't be found.";
  }
  await db().prepare("INSERT INTO plans (id, trainer_id, user_id, title, note, entries, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), coach.id, client?.id ?? null, title, note, JSON.stringify(entries), Date.now()).run();
  return null;
}
/** Copies a template to a client. */
export async function assign(coach: Coach, client: Client, templateId: string): Promise<string | null> {
  const r = await db().prepare("INSERT INTO plans (id, trainer_id, user_id, title, note, entries, created_at) SELECT ?1, trainer_id, ?2, title, note, entries, ?3 FROM plans WHERE id = ?4 AND trainer_id = ?5 AND user_id IS NULL").bind(crypto.randomUUID(), client.id, Date.now(), templateId, coach.id).run();
  return r.meta.changes ? null : "That template can't be found.";
}
export const deletePlan = (coach: Coach, id: string, client?: Client) => db().prepare("DELETE FROM plans WHERE id = ? AND trainer_id = ? AND user_id IS ?").bind(id, coach.id, client?.id ?? null).run();

/** Start hours for each weekday, Sunday first, in London time. */
export async function hours(coach: Coach): Promise<number[][]> {
  const r = await db().prepare("SELECT week FROM trainer_hours WHERE trainer_id = ?").bind(coach.id).first<{ week: string }>();
  return r ? JSON.parse(r.week) : coach.trainer.week;
}
/** Form field: slot (repeated), "weekday-hour", for example "1-17" for Monday at 17:00. */
export async function saveHours(coach: Coach, form: FormData): Promise<string | null> {
  const week: number[][] = [[], [], [], [], [], [], []];
  for (const s of new Set(form.getAll("slot").map(String))) {
    const m = /^([0-6])-(\d{1,2})$/.exec(s), h = Number(m?.[2]);
    if (!m || h < 5 || h > 21) return "Hours must be between 05:00 and 21:00.";
    week[Number(m[1])]!.push(h);
  }
  week.forEach((d) => d.sort((a, b) => a - b));
  await db().prepare("INSERT INTO trainer_hours (trainer_id, week) VALUES (?, ?) ON CONFLICT (trainer_id) DO UPDATE SET week = excluded.week").bind(coach.id, JSON.stringify(week)).run();
  return null;
}
export const timeOff = async (coach: Coach) => (await db().prepare("SELECT day FROM time_off WHERE trainer_id = ? AND day >= ? ORDER BY day").bind(coach.id, londonDay()).all<{ day: string }>()).results.map((r) => r.day);
/** Stops new bookings on a day. Sessions already booked stay, so the trainer must cancel them. */
export async function addTimeOff(coach: Coach, day: string): Promise<string | null> {
  if (!isDay(day) || day < londonDay() || day > addDays(londonDay(), 366)) return "Choose a day in the next year.";
  await db().prepare("INSERT OR IGNORE INTO time_off (trainer_id, day) VALUES (?, ?)").bind(coach.id, day).run();
  const booked = await sessionsBetween(coach, ...dayBounds(day));
  return booked.length ? `Day off saved. ${booked.length} ${booked.length === 1 ? "session is" : "sessions are"} still booked that day.` : null;
}
export const removeTimeOff = (coach: Coach, day: string) => db().prepare("DELETE FROM time_off WHERE trainer_id = ? AND day = ?").bind(coach.id, day).run();

export type Sale = { id: string; amount: number; pack: number; status: "paid" | "refunding" | "cancelled"; paid_at: number; client: string };
/** Sales for the last six months, newest first. Refunds are kept in the list and left out of totals. */
export async function sales(coach: Coach): Promise<{ sales: Sale[]; months: { month: string; total: number }[] }> {
  const { results } = await db().prepare("SELECT b.id, b.amount, b.pack, b.status, b.paid_at, COALESCE(NULLIF(u.name, ''), u.email, 'Deleted account') client FROM bookings b LEFT JOIN users u ON u.id = b.user_id WHERE b.trainer_id = ? AND b.paid_at > ? AND b.status IN ('paid', 'refunding', 'cancelled') ORDER BY b.paid_at DESC").bind(coach.id, Date.now() - 184 * DAY).all<Sale>();
  const now = londonDay(), months: { month: string; total: number }[] = [];
  for (let i = 5; i >= 0; i--) months.push({ month: new Date(Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 1 - i, 1)).toISOString().slice(0, 7), total: 0 });
  for (const s of results) if (s.status === "paid") { const m = months.find((x) => x.month === londonDay(s.paid_at).slice(0, 7)); if (m) m.total += s.amount; }
  return { sales: results, months };
}

export type Message = { id: string; from_trainer: number; body: string; created_at: number; read_at: number | null };
/** Shared by both sides. Callers must already have proven the pair: the trainer through clientOf, the client by their own id. */
export const thread = async (trainerId: string, userId: string) =>
  (await db().prepare("SELECT * FROM (SELECT id, from_trainer, body, created_at, read_at FROM messages WHERE trainer_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 100) ORDER BY created_at").bind(trainerId, userId).all<Message>()).results;
export const readThread = (trainerId: string, userId: string, asTrainer: boolean) =>
  db().prepare("UPDATE messages SET read_at = ? WHERE trainer_id = ? AND user_id = ? AND from_trainer = ? AND read_at IS NULL").bind(Date.now(), trainerId, userId, asTrainer ? 0 : 1).run();
/** The insert itself checks that the two are linked. */
export async function send(trainerId: string, userId: string, asTrainer: boolean, form: FormData): Promise<string | null> {
  const body = text(form.get("body"), 2000);
  if (!body) return "Write a message first.";
  const r = await db().prepare("INSERT INTO messages (id, trainer_id, user_id, from_trainer, body, created_at) SELECT ?1, trainer_id, user_id, ?2, ?3, ?4 FROM coaching WHERE trainer_id = ?5 AND user_id = ?6").bind(crypto.randomUUID(), asTrainer ? 1 : 0, body, Date.now(), trainerId, userId).run();
  return r.meta.changes ? null : "You can only message someone you're training with.";
}
