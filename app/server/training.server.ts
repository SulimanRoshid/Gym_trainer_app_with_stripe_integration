/** A client's own training data. Every function takes the owner's id first and never reads a row without it. */
import { env } from "cloudflare:workers";
import { audit } from "./access.server";
import { isDay, londonDay, time } from "../lib/slots";
import { readEntries, type Entry, type Plan, type Workout } from "../lib/training";

const db = () => env.DB;
export const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const whole = (v: unknown, min: number, max: number) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};
const parse = <T extends { entries: unknown }>(r: T) => ({ ...r, entries: JSON.parse(r.entries as string) });

/** Newest first. */
export async function workouts(userId: string, limit = 400): Promise<Workout[]> {
  const { results } = await db().prepare("SELECT id, day, title, entries, minutes, effort, note, created_at FROM workouts WHERE user_id = ? ORDER BY day DESC, created_at DESC LIMIT ?").bind(userId, limit).all<Workout>();
  return results.map(parse) as Workout[];
}
export async function workout(userId: string, id: string) {
  const r = await db().prepare("SELECT id, day, title, entries, minutes, effort, note, created_at FROM workouts WHERE user_id = ? AND id = ?").bind(userId, id).first<Workout>();
  return r ? (parse(r) as Workout) : null;
}
/** Form fields: day, title, entries (JSON), minutes, effort, note. Returns the id, or what to fix. */
export async function saveWorkout(userId: string, form: FormData, id?: string): Promise<{ id: string } | { error: string }> {
  const day = form.get("day"), entries: Entry[] | null = readEntries(form.get("entries"));
  const minutes = whole(form.get("minutes"), 1, 600), effort = whole(form.get("effort"), 1, 10);
  const title = text(form.get("title"), 80) || "Workout", note = text(form.get("note"), 1000);
  if (!isDay(day) || day < "2000-01-01" || day > londonDay()) return { error: "Choose a date that isn't in the future." };
  if (!entries) return { error: "Check the sets: reps go from 1 to 500 and weights up to 600 kg." };
  if (minutes === undefined) return { error: "Duration must be between 1 and 600 minutes." };
  if (effort === undefined) return { error: "Effort goes from 1 to 10." };
  if (!entries.length && !minutes) return { error: "Add at least one set, or how long you trained for." };
  if (id) {
    const r = await db().prepare("UPDATE workouts SET day = ?, title = ?, entries = ?, minutes = ?, effort = ?, note = ? WHERE id = ? AND user_id = ?").bind(day, title, JSON.stringify(entries), minutes, effort, note, id, userId).run();
    return r.meta.changes ? { id } : { error: "That workout can't be found." };
  }
  const sent = String(form.get("key") ?? ""), made = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(sent) ? sent : crypto.randomUUID();
  // The same key means the same workout, sent again after a lost reply.
  const r =   await db().prepare("INSERT INTO workouts (id, user_id, day, title, entries, minutes, effort, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET day = excluded.day, title = excluded.title, entries = excluded.entries, minutes = excluded.minutes, effort = excluded.effort, note = excluded.note WHERE user_id = excluded.user_id").bind(made, userId, day, title, JSON.stringify(entries), minutes, effort, note, Date.now()).run();
  return r.meta.changes ? { id: made } : { error: "That workout couldn't be saved. Try again." };
}
export const deleteWorkout = (userId: string, id: string) => db().prepare("DELETE FROM workouts WHERE id = ? AND user_id = ?").bind(id, userId).run();

export type Weight = { day: string; kg: number };
/** Oldest first. */
export const weights = async (userId: string) => (await db().prepare("SELECT day, kg FROM weights WHERE user_id = ? ORDER BY day").bind(userId).all<Weight>()).results;
export async function saveWeight(userId: string, form: FormData): Promise<string | null> {
  const day = form.get("day") || londonDay(), kg = Number(form.get("kg"));
  if (!isDay(day) || day > londonDay()) return "Choose a date that isn't in the future.";
  if (!(kg >= 20 && kg <= 400)) return "Enter a weight between 20 and 400 kg.";
  await db().prepare("INSERT INTO weights (user_id, day, kg) VALUES (?, ?, ?) ON CONFLICT (user_id, day) DO UPDATE SET kg = excluded.kg").bind(userId, day, Math.round(kg * 10) / 10).run();
  return null;
}
export const deleteWeight = (userId: string, day: string) => db().prepare("DELETE FROM weights WHERE user_id = ? AND day = ?").bind(userId, day).run();

export type Goal = { id: string; title: string; due: string | null; done_at: number | null; created_at: number };
export const goals = async (userId: string) => (await db().prepare("SELECT id, title, due, done_at, created_at FROM goals WHERE user_id = ? ORDER BY done_at IS NOT NULL, due IS NULL, due, created_at").bind(userId).all<Goal>()).results;
export async function addGoal(userId: string, form: FormData): Promise<string | null> {
  const title = text(form.get("title"), 120), due = form.get("due") || null;
  if (!title) return "Describe the goal.";
  if (due !== null && !isDay(due)) return "Choose a valid date.";
  const r = await db().prepare("INSERT INTO goals (id, user_id, title, due, created_at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT COUNT(*) FROM goals WHERE user_id = ?2) < 50").bind(crypto.randomUUID(), userId, title, due, Date.now()).run();
  return r.meta.changes ? null : "You have 50 goals already. Delete one first.";
}
export const toggleGoal = (userId: string, id: string) => db().prepare("UPDATE goals SET done_at = CASE WHEN done_at IS NULL THEN ? END WHERE id = ? AND user_id = ?").bind(Date.now(), id, userId).run();
export const deleteGoal = (userId: string, id: string) => db().prepare("DELETE FROM goals WHERE id = ? AND user_id = ?").bind(id, userId).run();

export type Reminder = { id: string; title: string; days: string; at: string; email: number; done_on: string | null };
export const reminders = async (userId: string) => (await db().prepare("SELECT id, title, days, at, email, done_on FROM reminders WHERE user_id = ? ORDER BY at, created_at").bind(userId).all<Reminder>()).results;
/** Today's reminders in London time. */
export const dueToday = (list: Reminder[], today = londonDay()) => list.filter((r) => r.days[new Date(today + "T00:00:00Z").getUTCDay()] === "1").map((r) => ({ ...r, done: r.done_on === today }));
/** Form fields: title, day (repeated, 0 = Sunday), at ("07:30"), email ("on"). */
export async function addReminder(userId: string, form: FormData): Promise<string | null> {
  const title = text(form.get("title"), 80), at = String(form.get("at")), picked = new Set(form.getAll("day").map(String));
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => (picked.has(String(d)) ? "1" : "0")).join("");
  if (!title) return "Say what to remind you about.";
  if (days === "0000000") return "Choose at least one day.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) return "Choose a time.";
  // If today's time has already gone, the first email is on the next day.
  const today = londonDay(), gone = at <= time(new Date().toISOString()) ? today : null;
  const r = await db().prepare("INSERT INTO reminders (id, user_id, title, days, at, email, created_at, sent_on) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE (SELECT COUNT(*) FROM reminders WHERE user_id = ?2) < 20").bind(crypto.randomUUID(), userId, title, days, at, form.get("email") ? 1 : 0, Date.now(), gone).run();
  return r.meta.changes ? null : "You have 20 reminders already. Delete one first.";
}
export const tickReminder = (userId: string, id: string) => db().prepare("UPDATE reminders SET done_on = CASE WHEN done_on IS ?1 THEN NULL ELSE ?1 END WHERE id = ?2 AND user_id = ?3").bind(londonDay(), id, userId).run();
export const deleteReminder = (userId: string, id: string) => db().prepare("DELETE FROM reminders WHERE id = ? AND user_id = ?").bind(id, userId).run();

export type MyTrainer = { trainer_id: string; share: boolean; share_changed_at: number | null; unread: number };
export async function myTrainers(userId: string): Promise<MyTrainer[]> {
  const { results } = await db().prepare("SELECT c.trainer_id, c.share, c.share_changed_at, (SELECT COUNT(*) FROM messages m WHERE m.trainer_id = c.trainer_id AND m.user_id = c.user_id AND m.from_trainer = 1 AND m.read_at IS NULL) unread FROM coaching c WHERE c.user_id = ? ORDER BY c.started_at DESC").bind(userId).all<Omit<MyTrainer, "share"> & { share: number }>();
  return results.map((r) => ({ ...r, share: r.share === 1 }));
}
export async function setSharing(userId: string, trainerId: string, on: boolean) {
  const r = await db().prepare("UPDATE coaching SET share = ?1, share_changed_at = ?2 WHERE user_id = ?3 AND trainer_id = ?4 AND share <> ?1").bind(on ? 1 : 0, Date.now(), userId, trainerId).run();
  if (r.meta.changes) await audit(userId, on ? "share-on" : "share-off", trainerId).run();
}
/** Plans trainers have set for this client, newest first. */
export async function myPlans(userId: string): Promise<(Plan & { trainer_id: string })[]> {
  const { results } = await db().prepare("SELECT id, trainer_id, user_id, title, entries, note, created_at FROM plans WHERE user_id = ? ORDER BY created_at DESC").bind(userId).all<Plan & { trainer_id: string }>();
  return results.map(parse) as (Plan & { trainer_id: string })[];
}

export async function saveProfile(userId: string, form: FormData): Promise<string | null> {
  const goal = whole(form.get("weekly_goal"), 1, 7);
  if (!goal) return "Choose a weekly goal from 1 to 7.";
  await db().prepare("UPDATE users SET name = ?, weekly_goal = ? WHERE id = ?").bind(text(form.get("name"), 60), goal, userId).run();
  return null;
}
/** Everything held about one person, for download. Trainers' private notes about them are included: it is their data. */
export async function exportData(userId: string) {
  const get = async (sql: string) => (await db().prepare(sql).bind(userId).all()).results;
  const [account, bookings, sessions, logs, bodyWeights, goalRows, reminderRows, planRows, messageRows, noteRows, sharing] = await Promise.all([
    get("SELECT email, name, weekly_goal, created_at FROM users WHERE id = ?"),
    get("SELECT id, trainer_id, pack, amount, status, paid_at FROM bookings WHERE user_id = ?"),
    get("SELECT trainer_id, starts_at, status FROM appointments WHERE user_id = ?"),
    workouts(userId, 100000), weights(userId), goals(userId), reminders(userId), myPlans(userId),
    get("SELECT trainer_id, from_trainer, body, created_at FROM messages WHERE user_id = ? ORDER BY created_at"),
    get("SELECT trainer_id, body, created_at FROM notes WHERE user_id = ? ORDER BY created_at"),
    get("SELECT trainer_id, share, share_changed_at FROM coaching WHERE user_id = ?"),
  ]);
  return { account: account[0], bookings, sessions, workouts: logs, weights: bodyWeights, goals: goalRows, reminders: reminderRows, plans: planRows, messages: messageRows, trainerNotes: noteRows, sharing };
}
/** Removes the account and all training data. Purchases stay, without the person, because payments must be accounted for. */
export async function deleteAccount(userId: string): Promise<string | null> {
  const busy = await db().prepare("SELECT 1 FROM appointments WHERE user_id = ? AND status = 'booked' AND starts_at > ?").bind(userId, new Date().toISOString()).first();
  if (busy) return "You have sessions booked. Cancel them first, then delete your account.";
  const paying = await db().prepare("SELECT 1 FROM bookings WHERE user_id = ? AND (status = 'refunding' OR (status = 'held' AND hold_until > ?))").bind(userId, Date.now()).first();
  if (paying) return "You have a payment in progress. Finish or leave checkout, then try again.";
  await db().batch([
    db().prepare("UPDATE bookings SET email = NULL, user_id = NULL WHERE user_id = ?").bind(userId),
    db().prepare("DELETE FROM email_codes WHERE email = (SELECT email FROM users WHERE id = ?)").bind(userId),
    // Every other table follows by ON DELETE CASCADE.
    db().prepare("DELETE FROM users WHERE id = ?").bind(userId),
    db().prepare("INSERT INTO audit (id, at, action) VALUES (?, ?, 'account-deleted')").bind(crypto.randomUUID(), Date.now()),
  ]);
  return null;
}
