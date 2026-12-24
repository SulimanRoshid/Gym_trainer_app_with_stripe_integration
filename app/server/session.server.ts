import { env } from "cloudflare:workers";
import { hex, sign } from "./email.server";

export type User = { id: string; email: string; name: string; weekly_goal: number; demo_id: string | null; demo_until: number | null; created_at: number };
const DAY = 86400;
const db = () => env.DB;

export const token = () => hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
const cookie = (name: string, value: string, age: number) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
export const readCookie = (request: Request, name: "session" | "flow") =>
  new RegExp(`(?:^|;\\s*)${name}=([0-9a-f]{64})(?:;|$)`).exec(request.headers.get("Cookie") ?? "")?.[1] ?? null;
export const flowCookie = (value: string) => cookie("flow", value, 15 * 60);
export const clearCookie = (name: "session" | "flow") => cookie(name, "", 0);

export async function currentUser(request: Request) {
  const t = readCookie(request, "session");
  if (!t) return null;
  return db().prepare("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND s.expires_at > ?2 AND (u.demo_until IS NULL OR u.demo_until > ?2)")
    .bind(await sign(t), Date.now()).first<User>();
}

/** Starts a fresh session. Any session already in this browser is ended, so a planted cookie can't be reused. */
export async function openSession(user: User, request: Request) {
  const t = token(), old = readCookie(request, "session"), now = Date.now();
  const coach = await db().prepare("SELECT 1 FROM trainer_access WHERE user_id = ?").bind(user.id).first();
  // Trainers hold other people's data, so they sign in more often.
  const life = user.demo_until ? Math.floor((user.demo_until - now) / 1000) : (coach ? 7 : 30) * DAY;
  await db().batch([
    db().prepare("DELETE FROM sessions WHERE token_hash = ? OR expires_at < ?").bind(old ? await sign(old) : "", now),
    db().prepare("INSERT INTO sessions (token_hash, user_id, agent, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
      .bind(await sign(t), user.id, (request.headers.get("User-Agent") ?? "").slice(0, 300), now, now + life * 1000),
  ]);
  return cookie("session", t, life);
}

/** Signs in a proven email, creating the account the first time, and attaches anything bought with that email. */
export async function signIn(email: string, request: Request) {
  await db().prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?) ON CONFLICT (email) DO NOTHING").bind(crypto.randomUUID(), email, Date.now()).run();
  const user = (await db().prepare("SELECT * FROM users WHERE email = ?").bind(email).first<User>())!;
  await db().batch([
    db().prepare("UPDATE bookings SET user_id = ?1 WHERE email = ?2 AND user_id IS NULL").bind(user.id, email),
    db().prepare("UPDATE appointments SET user_id = ?1 WHERE user_id IS NULL AND booking_id IN (SELECT id FROM bookings WHERE user_id = ?1)").bind(user.id),
    db().prepare("INSERT OR IGNORE INTO coaching (trainer_id, user_id, started_at) SELECT DISTINCT trainer_id, user_id, ?2 FROM bookings WHERE user_id = ?1 AND status = 'paid'").bind(user.id, Date.now()),
  ]);
  return { user, cookie: await openSession(user, request) };
}

export async function signOut(request: Request) {
  const t = readCookie(request, "session");
  if (t) await db().prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sign(t)).run();
  return clearCookie("session");
}
export async function devices(user: User, request: Request) {
  const mine = await sign(readCookie(request, "session") ?? "");
  const { results } = await db().prepare("SELECT token_hash, agent, created_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC").bind(user.id, Date.now()).all<{ token_hash: string; agent: string; created_at: number }>();
  return results.map((r) => ({ device: describe(r.agent), since: r.created_at, current: r.token_hash === mine }));
}
export async function signOutOthers(user: User, request: Request) {
  await db().prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?").bind(user.id, await sign(readCookie(request, "session") ?? "")).run();
}
function describe(a: string) {
  const app = /Edg\//.test(a) ? "Edge" : /Firefox\//.test(a) ? "Firefox" : /Chrome\//.test(a) ? "Chrome" : /Safari\//.test(a) ? "Safari" : "Browser";
  const os = /iPhone|iPad/.test(a) ? "iPhone or iPad" : /Android/.test(a) ? "Android" : /Windows/.test(a) ? "Windows" : /Mac OS/.test(a) ? "Mac" : /Linux/.test(a) ? "Linux" : "unknown device";
  return `${app} on ${os}`;
}

/** Only ever a path on this site, so a crafted link can't send someone elsewhere after signing in. */
export function safeNext(v: unknown) {
  const s = String(v ?? "");
  if (!/^\/(?![/\\])[\x21-\x7e]*$/.test(s)) return null;
  const u = new URL(s, "https://site.invalid");
  return u.origin === "https://site.invalid" ? u.pathname + u.search : null;
}
