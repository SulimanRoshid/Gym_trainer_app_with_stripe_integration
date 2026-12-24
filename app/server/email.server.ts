import { env } from "cloudflare:workers";

const CODE_MS = 10 * 60_000;
const TRIES = 5;
const PER_HOUR = 5;
const WAIT_MS = 30_000;
const SESSION_S = 30 * 86400;
const FROM = { email: "login@gymapp.space", name: "gymapp" };
type Code = { id: string; email: string; code_hash: string; attempts: number; created_at: number; expires_at: number };
type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const db = () => env.DB;

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
/** Keyed, because a plain hash of six digits could be reversed by trying them all. */
async function sign(text: string) {
  if (!env.CODE_SECRET) throw new Error("CODE_SECRET is not set");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.CODE_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}
function sixDigits() {
  const n = new Uint32Array(1);
  // Reject the uneven tail so every code is equally likely.
  do crypto.getRandomValues(n); while (n[0]! >= 4_294_000_000);
  return String(n[0]! % 1_000_000).padStart(6, "0");
}
export const cleanEmail = (v: unknown) => {
  const e = String(v ?? "").trim().toLowerCase();
  return e.length <= 254 && /^[^\s@<>"(),:;\\]+@[^\s@<>"(),:;\\]+\.[^\s@.<>"(),:;\\]{2,}$/.test(e) ? e : null;
};

/** The newest unused code for a booking, if it still works. */
export const pendingCode = (booking: string) =>
  db().prepare("SELECT * FROM (SELECT * FROM email_codes WHERE booking_id = ?1 ORDER BY created_at DESC LIMIT 1) WHERE used_at IS NULL AND expires_at > ?2")
    .bind(booking, Date.now()).first<Code>();

export async function sendCode(booking: string, input: unknown): Promise<Result> {
  const email = cleanEmail(input);
  if (!email) return fail("Enter a valid email address.");
  const now = Date.now();
  const recent = await db().prepare("SELECT COUNT(*) n, MAX(CASE WHEN email = ?1 THEN created_at END) last FROM email_codes WHERE (email = ?1 OR booking_id = ?2) AND created_at > ?3")
    .bind(email, booking, now - 3600_000).first<{ n: number; last: number | null }>();
  if (recent!.n >= PER_HOUR) return fail("Too many codes requested. Try again in an hour.");
  if (recent!.last && now - recent!.last < WAIT_MS) return fail("We just sent a code. Wait 30 seconds before asking for another.");
  const id = crypto.randomUUID(), code = sixDigits();
  await db().batch([
    db().prepare("DELETE FROM email_codes WHERE created_at < ?").bind(now - 86400_000),
    db().prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    db().prepare("INSERT INTO email_codes (id, booking_id, email, code_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, booking, email, await sign(`${id}:${code}`), now, now + CODE_MS),
  ]);
  try {
    await env.EMAIL.send({
      to: email,
      from: FROM,
      subject: `${code} is your gymapp code`,
      text: `Your gymapp code is ${code}\n\nEnter it to confirm your email and carry on to payment. It works for 10 minutes.\n\nIf you didn't ask for this, you can ignore it.`,
      html: `<div style="font-family:system-ui,sans-serif;max-width:440px;margin:0 auto;padding:32px 20px;color:#111315"><p style="font-size:18px;font-weight:700;margin:0 0 24px">gymapp</p><p style="font-size:16px;margin:0 0 16px">Enter this code to confirm your email and carry on to payment.</p><p style="font:700 36px ui-monospace,monospace;letter-spacing:8px;background:#f1f2f3;border-radius:10px;padding:20px;text-align:center;margin:0 0 16px">${code}</p><p style="font-size:14px;color:#555b60;margin:0">It works for 10 minutes. If you didn't ask for this, you can ignore it.</p></div>`,
    });
  } catch (e) {
    // An undelivered code must not count against the limits or leave the page waiting for it.
    await db().prepare("DELETE FROM email_codes WHERE id = ?").bind(id).run();
    const reason = (e as { code?: string }).code ?? "unknown";
    console.error("Code not sent:", reason, e instanceof Error ? e.message.replaceAll(email, "[email]") : "");
    return fail(reason === "E_RECIPIENT_PLAN_RESTRICTED" || reason === "E_RECIPIENT_NOT_ALLOWED"
      ? "We can't email that address yet. While this site is being tested, codes only go to approved addresses."
      : "We couldn't send the code. Check the address, or try again in a minute.");
  }
  return { ok: true };
}

/** Returns the proven email. Each guess is counted before it is checked, so parallel guesses can't beat the limit. */
export async function checkCode(booking: string, input: unknown): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  const code = String(input ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { ok: false, error: "Enter the six digits from the email." };
  const pending = await pendingCode(booking);
  if (!pending) return { ok: false, error: "That code has expired. Send a new one." };
  const row = await db().prepare("UPDATE email_codes SET attempts = attempts + 1 WHERE id = ? AND used_at IS NULL AND attempts < ? RETURNING *").bind(pending.id, TRIES).first<Code>();
  if (!row) return { ok: false, error: "Too many wrong tries. Send a new code." };
  if ((await sign(`${row.id}:${code}`)) !== row.code_hash) {
    const left = TRIES - row.attempts;
    return { ok: false, error: left ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Send a new code." };
  }
  const used = await db().prepare("UPDATE email_codes SET used_at = ? WHERE id = ? AND used_at IS NULL").bind(Date.now(), row.id).run();
  return used.meta.changes ? { ok: true, email: row.email } : { ok: false, error: "That code has been used. Send a new one." };
}

const cookie = (value: string, age: number) => `session=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const token = (request: Request) => /(?:^|;\s*)session=([0-9a-f]{64})/.exec(request.headers.get("Cookie") ?? "")?.[1];

export async function signIn(email: string) {
  const t = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
  await db().prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await sign(t), email, Date.now() + SESSION_S * 1000).run();
  return cookie(t, SESSION_S);
}
export async function signedIn(request: Request) {
  const t = token(request);
  if (!t) return null;
  const s = await db().prepare("SELECT email FROM sessions WHERE token_hash = ? AND expires_at > ?").bind(await sign(t), Date.now()).first<{ email: string }>();
  return s?.email ?? null;
}
export async function signOut(request: Request) {
  const t = token(request);
  if (t) await db().prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sign(t)).run();
  return cookie("", 0);
}
