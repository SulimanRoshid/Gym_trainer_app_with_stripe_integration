// Booking rules against a running dev server and the Stripe sandbox: node tests/flow.e2e.mjs [origin]
import assert from "node:assert/strict";
import { offered } from "../app/lib/slots.ts";
import { TRAINERS } from "../app/lib/trainers.ts";
import { mailedCode } from "./mail.mjs";
const origin = process.argv[2] ?? "http://localhost:3000";
const post = (path, body = {}, headers = {}) =>
  fetch(origin + path, { method: "POST", redirect: "manual", headers: { Origin: origin, ...headers }, body: body instanceof Object ? new URLSearchParams(body) : body });
const t = TRAINERS.find((x) => x.id === "marcus-vale");
const html = await (await fetch(`${origin}/trainers/${t.id}`)).text();
const free = offered(t).filter((s) => html.includes(s));
const slot = free.at(-1);

const race = await Promise.all([1, 2, 3, 4].map(() => post(`/trainers/${t.id}`, { pack: 1, slot })));
assert.deepEqual(race.map((r) => r.status).sort(), [302, 409, 409, 409]);
console.log("ok  four people, one slot: exactly one gets it");
const checkout = race.find((r) => r.status === 302).headers.get("location");
const id = checkout.split("/").pop();
assert.ok(!(await (await fetch(`${origin}/trainers/${t.id}`)).text()).includes(`value="${slot}"`));

assert.equal((await post(`/trainers/${t.id}`, { pack: 3, slot: free[0] })).status, 400);
assert.equal((await post(`/trainers/${t.id}`, { pack: 1, slot: "2020-01-01T09:00:00.000Z" })).status, 409);
console.log("ok  made-up packs and times are refused");
assert.equal((await post(`/trainers/${t.id}`, { pack: 1, slot: free[0] }, { Origin: "https://evil.example" })).status, 403);
console.log("ok  posts from another site are refused");
const forged = JSON.stringify({ id: "evt_x", object: "event", type: "checkout.session.completed", data: { object: { id: "cs_test_x" } } });
assert.equal((await post("/api/stripe/webhook", forged)).status, 400);
assert.equal((await post("/api/stripe/webhook", forged, { "stripe-signature": `t=${Math.floor(Date.now() / 1000)},v1=${"0".repeat(64)}` })).status, 400);
console.log("ok  unsigned and forged webhooks are refused");
const unpaid = await (await fetch(`${origin}/booking/${id}`)).text();
assert.ok(!unpaid.includes("You&#x27;re booked") && unpaid.includes("Checking your payment"));
assert.equal((await fetch(`${origin}/booking/${id}/calendar.ics`)).status, 404);
assert.match((await post(`/booking/${id}`)).headers.get("location"), /^\/login/);
console.log("ok  opening the booking page without paying confirms nothing, and refunds need a sign-in");
assert.equal((await post(checkout, { intent: "leave" })).headers.get("location"), `/trainers/${t.id}`);
const again = await post(`/trainers/${t.id}`, { pack: 1, slot });
assert.equal(again.status, 302);
await post(again.headers.get("location"), { intent: "leave" });
console.log("ok  leaving checkout frees the slot");

if (origin.includes("localhost")) {
  const start = async (s, headers) => (await post(`/trainers/${t.id}`, { pack: 1, slot: s }, headers)).headers.get("location");
  const page = async (p, headers = {}) => (await fetch(origin + p, { headers, redirect: "manual" })).text();
  const bad = (c) => (c === "111111" ? "222222" : "111111");
  const a = await start(free.at(-2)), email = `flow${Date.now()}@example.com`;
  assert.ok(!(await page(a)).includes("cs_test_"), "no Stripe secret before the email is proven");
  assert.equal((await post(a, { intent: "verify", code: "123456" })).status, 400);
  assert.equal((await post(a, { intent: "send", email: "not-an-email" })).status, 400);
  assert.equal((await post(a, { intent: "send", email: "a@b.com,c@d.com" })).status, 400);
  let since = Date.now();
  assert.equal((await post(a, { intent: "send", email })).status, 302);
  const code = await mailedCode(since);
  const again = await post(a, { intent: "send", email });
  assert.equal(again.status, 400);
  assert.match(await again.text(), /Wait 30 seconds/);
  console.log("ok  bad addresses, guesses before sending, and rapid resends are refused");

  const b = await start(free.at(-3));
  assert.equal((await post(b, { intent: "verify", code })).status, 400);
  console.log("ok  a code only works for the booking it was sent for");
  const guesses = await Promise.all(Array.from({ length: 8 }, () => post(a, { intent: "verify", code: bad(code) })));
  assert.ok(guesses.every((r) => r.status === 400));
  await new Promise((r) => setTimeout(r, 61000)); // clears the per-minute limit, which would hide the result
  assert.equal((await post(a, { intent: "verify", code })).status, 400);
  assert.ok(!(await page(a)).includes("cs_test_"));
  console.log("ok  after five wrong tries even the right code is dead");

  since = Date.now();
  await post(b, { intent: "send", email: `B-${email}` });
  const right = await mailedCode(since);
  const twice = await Promise.all([1, 2].map(() => post(b, { intent: "verify", code: right })));
  const cookies = twice.map((r) => r.headers.get("set-cookie")).filter(Boolean);
  assert.equal(cookies.length, 1, "a code can be used once");
  assert.match(cookies[0], /^session=[0-9a-f]{64}; Path=\/; HttpOnly; Secure; SameSite=Lax/);
  const Cookie = cookies[0].split(";")[0];
  assert.ok((await page(b, { Cookie })).includes("cs_test_"), "payment opens");
  assert.equal((await fetch(origin + b)).status, 404);
  assert.equal((await post(b, { intent: "leave" })).status, 404);
  console.log("ok  the right code works once, then payment opens, and only for that person");
  const c = await start(free.at(-4), { Cookie });
  assert.ok((await page(c, { Cookie })).includes("cs_test_"));
  console.log("ok  a signed-in browser goes straight to payment");
  const out = await post(c, { intent: "change" }, { Cookie });
  assert.match(out.headers.get("set-cookie"), /Max-Age=0/);
  assert.ok(!(await page(c)).includes("cs_test_"));
  const d = await start(free.at(-5), { Cookie });
  assert.ok(!(await page(d)).includes("cs_test_"), "the old login is dead");
  console.log("ok  changing email closes payment and signs out");
  for (const x of [a, c, d]) await post(x, { intent: "leave" });
}
