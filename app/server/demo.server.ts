/** Private demo workspaces: a client, a trainer and four more clients, all invented, removed after a day. */
import { env } from "cloudflare:workers";
import { addDays, closed, london, londonDay } from "../lib/slots";
import type { User } from "./session.server";

const LIFE = 24 * 3600_000;
const PER_DAY = 60;
const NAMES = ["Sam Taylor", "Nadia Hussain", "Ben Ashworth", "Chloe Martin", "Ravi Shah"];
const db = () => env.DB;

export async function createDemo(): Promise<string | null> {
  const now = Date.now(), id = crypto.randomUUID().slice(0, 13).replace("-", ""), coach = `demo-${id}`, day = londonDay();
  const made = await db().prepare("SELECT COUNT(DISTINCT demo_id) n FROM users WHERE demo_id IS NOT NULL AND created_at > ?").bind(now - LIFE).first<{ n: number }>();
  if (made!.n >= PER_DAY) return null;
  const q: D1PreparedStatement[] = [];
  const run = (sql: string, ...v: unknown[]) => q.push(db().prepare(sql).bind(...v));
  const uid = () => crypto.randomUUID();
  const at = (offset: number, hour: number) => {
    while (closed(addDays(day, offset))) offset += offset < 0 ? -1 : 1;
    const [y, m, d] = addDays(day, offset).split("-").map(Number); return london(y!, m!, d!, hour).toISOString(); };
  const user = (name: string, i: number) => {
    const u = uid();
    run("INSERT INTO users (id, email, name, weekly_goal, demo_id, demo_until, created_at) VALUES (?, ?, ?, 3, ?, ?, ?)", u, `${id}-${i}@demo.invalid`, name, id, now + LIFE, now);
    return u;
  };
  const trainerUser = user("Alex Morgan", 9);
  run("INSERT INTO trainer_access (user_id, trainer_id, granted_at) VALUES (?, ?, ?)", trainerUser, coach, now);

  const lifts: [string, number, number][][] = [
    [["Back squat", 60, 6], ["Bench press", 42.5, 6], ["Barbell row", 40, 8]],
    [["Deadlift", 80, 5], ["Overhead press", 27.5, 6], ["Lunge", 16, 10]],
  ];
  NAMES.forEach((name, n) => {
    const u = user(name, n), share = n !== 3, pack = n === 2 ? 5 : 10, paid = now - (60 - n * 8) * 86400_000, booking = uid();
    run("INSERT INTO coaching (trainer_id, user_id, share, share_changed_at, started_at) VALUES (?, ?, ?, ?, ?)", coach, u, share ? 1 : 0, paid, paid);
    run("INSERT INTO bookings (id, trainer_id, user_id, slot_start, pack, amount, email, status, hold_until, created_at, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'paid', 0, ?, ?)", booking, coach, u, at(-50 + n * 8, 9), pack, pack === 5 ? 37500 : 70000, `${id}-${n}@demo.invalid`, paid, paid);
    const done = [6, 4, 5, 3, 2][n]!;
    for (let i = 0; i < done; i++) run("INSERT INTO appointments (id, booking_id, trainer_id, user_id, starts_at, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", uid(), booking, coach, u, at(-5 - i * 7 - (n % 3), 7 + n), n === 4 && i === 0 ? "no_show" : "completed", paid);
    const soon: [number, number][] = n === 0 ? [[0, 18], [3, 8]] : n === 1 ? [[0, 7], [4, 17]] : n === 3 ? [[1, 12]] : [];
    for (const [d, h] of soon) run("INSERT INTO appointments (id, booking_id, trainer_id, user_id, starts_at, status, created_at) VALUES (?, ?, ?, ?, ?, 'booked', ?)", uid(), booking, coach, u, at(d, h), now);
    // Ravi stopped logging, so the trainer has someone to chase.
    const from = n === 4 ? 21 : 1, step = n === 0 ? 2.2 : 3.6, total = n === 0 ? 28 : 12;
    for (let i = 0; i < total; i++) {
      const ago = Math.round(from + i * step), grow = (total - i) * (n === 0 ? 0.9 : 0.7);
      const entries = lifts[i % 2]!.map(([exercise, kg, reps]) => ({ exercise, sets: [0, 1, 2].map((s) => ({ reps: reps - (s === 2 && i % 3 === 0 ? 1 : 0), kg: Math.round((kg + grow * (kg / 60) + n * 4) / 2.5) * 2.5 })) }));
      run("INSERT INTO workouts (id, user_id, day, title, entries, minutes, effort, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?)", uid(), u, addDays(day, -ago), i % 2 ? "Lower and press" : "Full body strength", JSON.stringify(entries), 48 + ((i * 7) % 20), 6 + (i % 4), now - ago * 86400_000);
    }
    if (n < 2) for (let i = 0; i < 9; i++) run("INSERT INTO weights (user_id, day, kg) VALUES (?, ?, ?)", u, addDays(day, -i * 7), Math.round((78 + n * 6 + i * 0.35 + (i % 2) * 0.3) * 10) / 10);
  });
  const sam = `${id}-0@demo.invalid`, who = "(SELECT id FROM users WHERE email = ?)";
  const plan = (title: string, entries: unknown[], note: string, client: boolean) => run(`INSERT INTO plans (id, trainer_id, user_id, title, entries, note, created_at) VALUES (?, ?, ${client ? who : "?"}, ?, ?, ?, ?)`, uid(), coach, client ? sam : null, title, JSON.stringify(entries), note, now);
  const a = [{ exercise: "Back squat", sets: 4, reps: 6, kg: 82.5 }, { exercise: "Bench press", sets: 3, reps: 6, kg: 60 }, { exercise: "Barbell row", sets: 3, reps: 8, kg: 55 }];
  const b = [{ exercise: "Deadlift", sets: 3, reps: 5, kg: 110 }, { exercise: "Overhead press", sets: 3, reps: 6, kg: 37.5 }, { exercise: "Lunge", sets: 3, reps: 10, kg: 20 }];
  plan("Full body strength", a, "Stop two reps before failure on the squats.", true);
  plan("Lower and press", b, "Keep the bar close on the deadlift.", true);
  plan("Full body strength", a, "", false);
  plan("Lower and press", b, "", false);
  plan("First week basics", [{ exercise: "Leg press", sets: 3, reps: 10, kg: 60 }, { exercise: "Lat pulldown", sets: 3, reps: 10, kg: 30 }, { exercise: "Plank", sets: 3, reps: 30, kg: null }], "Plank reps are seconds.", false);
  run(`INSERT INTO goals (id, user_id, title, due, created_at) VALUES (?, ${who}, 'Squat 100 kg', ?, ?)`, uid(), sam, addDays(day, 60), now);
  run(`INSERT INTO goals (id, user_id, title, due, done_at, created_at) VALUES (?, ${who}, 'Train three times a week for a month', NULL, ?, ?)`, uid(), sam, now, now);
  run(`INSERT INTO reminders (id, user_id, title, days, at, created_at) VALUES (?, ${who}, 'Pack gym bag', '1111111', '07:00', ?)`, uid(), sam, now);
  run(`INSERT INTO reminders (id, user_id, title, days, at, created_at) VALUES (?, ${who}, 'Weigh in', '0100000', '07:15', ?)`, uid(), sam, now);
  const say = (from: number, body: string, ago: number, read: boolean) => run(`INSERT INTO messages (id, trainer_id, user_id, from_trainer, body, created_at, read_at) VALUES (?, ?, ${who}, ?, ?, ?, ?)`, uid(), coach, sam, from, body, now - ago * 3600_000, read ? now : null);
  say(1, "Great depth on those squats last week. Ready to add a little weight?", 50, true);
  say(0, "Definitely. Legs were sore for two days though!", 49, true);
  say(1, "That's normal. Take the warm-up slowly today and we'll see how it feels.", 3, false);
  run(`INSERT INTO messages (id, trainer_id, user_id, from_trainer, body, created_at) VALUES (?, ?, ${who}, 0, 'Could we work on my deadlift next time? My back felt a bit off on Monday.', ?)`, uid(), coach, `${id}-1@demo.invalid`, now - 5 * 3600_000);
  run(`INSERT INTO notes (id, trainer_id, user_id, body, created_at) VALUES (?, ?, ${who}, 'Prefers short cues. Left ankle is a bit stiff, so warm it up first.', ?)`, uid(), coach, sam, now);
  await db().batch(q);
  return id;
}
/** The other seat in the same workspace. */
export const demoUser = (demoId: string, side: "client" | "trainer") =>
  db().prepare("SELECT * FROM users WHERE demo_id = ? AND email = ?").bind(demoId, `${demoId}-${side === "trainer" ? 9 : 0}@demo.invalid`).first<User>();

export async function purgeDemos(now = Date.now()) {
  const { results } = await db().prepare("SELECT DISTINCT demo_id FROM users WHERE demo_until < ? LIMIT 20").bind(now).all<{ demo_id: string }>();
  for (const { demo_id } of results) {
    const coach = `demo-${demo_id}`;
    await db().batch([
      ...["bookings", "appointments", "plans", "trainer_hours", "time_off"].map((t) => db().prepare(`DELETE FROM ${t} WHERE trainer_id = ?`).bind(coach)),
      db().prepare("DELETE FROM users WHERE demo_id = ?").bind(demo_id),
    ]);
  }
}
