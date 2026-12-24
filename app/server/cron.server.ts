import { env } from "cloudflare:workers";
import { londonDay, longDate, time } from "../lib/slots";
import { trainer } from "../lib/trainers";
import { purgeDemos } from "./demo.server";
import { notify } from "./email.server";

/** Runs every 15 minutes. Each reminder is claimed before it is sent, so an overlapping run can't send it twice. */
export async function tick(now = Date.now()) {
  const db = env.DB, today = londonDay(now), clock = time(new Date(now).toISOString());
  await db.batch([
    db.prepare("UPDATE appointments SET status = 'cancelled' WHERE status = 'held' AND hold_until < ?").bind(now - 3600_000),
    db.prepare("UPDATE bookings SET status = 'expired' WHERE status = 'held' AND hold_until < ?").bind(now - 3600_000),
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    db.prepare("DELETE FROM email_codes WHERE created_at < ?").bind(now - 86400_000),
  ]);
  await purgeDemos(now);
  // Up to an hour late, so a missed run catches up but an old reminder never arrives hours after its time.
  const from = new Date(now - 3600_000).toISOString(), since = time(from), before = londonDay(from);
  // Just after midnight that hour covers the end of yesterday too.
  const spans = before === today ? [[today, since, clock]] : [[before, since, "23:59"], [today, "", clock]];
  for (const [day, after, until] of spans as [string, string, string][]) {
    const { results: due } = await db.prepare("UPDATE reminders SET sent_on = ?1 WHERE email = 1 AND substr(days, ?2, 1) = '1' AND at > ?3 AND at <= ?4 AND sent_on IS NOT ?1 AND done_on IS NOT ?1 AND user_id IN (SELECT id FROM users WHERE demo_id IS NULL) RETURNING user_id, title")
      .bind(day, new Date(day + "T00:00:00Z").getUTCDay() + 1, after, until).all<{ user_id: string; title: string }>();
    for (const r of due) {
      const u = await db.prepare("SELECT email FROM users WHERE id = ?").bind(r.user_id).first<{ email: string }>();
      if (u) await notify(u.email, "Your gymapp reminder", `${r.title}\n\nTo stop these emails, delete the reminder on your Reminders page.`);
    }
  }
  const { results: soon } = await db.prepare("UPDATE appointments SET reminded_at = ?1 WHERE status = 'booked' AND reminded_at IS NULL AND starts_at > ?2 AND starts_at < ?3 AND created_at < ?4 AND user_id IN (SELECT id FROM users WHERE demo_id IS NULL) RETURNING user_id, trainer_id, starts_at")
    .bind(now, new Date(now).toISOString(), new Date(now + 25 * 3600_000).toISOString(), now - 3600_000).all<{ user_id: string; trainer_id: string; starts_at: string }>();
  for (const a of soon) {
    const u = await db.prepare("SELECT email FROM users WHERE id = ?").bind(a.user_id).first<{ email: string }>(), t = trainer(a.trainer_id);
    if (u && t) await notify(u.email, "Your training session is coming up", `${longDate(a.starts_at)} at ${time(a.starts_at)} with ${t.name}, ${t.gym}, ${t.area}.`);
  }
}
