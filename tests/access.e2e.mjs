// Who can reach what, against a running local dev server: node tests/access.e2e.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const origin = "http://localhost:3000";
const sql = (q) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "--json", "--command", q], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0].results;
const get = (path, Cookie = "") => fetch(origin + path, { redirect: "manual", headers: { Cookie } });
const post = (path, body, Cookie = "") => fetch(origin + path, { method: "POST", redirect: "manual", headers: { Origin: origin, Cookie }, body: new URLSearchParams(body) });
const seat = async (as, Cookie) => {
  const r = await post("/demo", { as }, Cookie);
  assert.equal(r.status, 302, "a demo opened (at most 3 a minute)");
  return r.headers.get("set-cookie").split(";")[0];
};
const pages = ["/app", "/app/log", "/app/log/new", "/app/trends", "/app/plan", "/app/sessions", "/app/reminders", "/app/messages", "/app/account", "/app/export"];
const coachPages = ["/coach", "/coach/clients", "/coach/schedule", "/coach/plans", "/coach/earnings"];

for (const p of [...pages, ...coachPages, "/admin"]) assert.match((await get(p)).headers.get("location") ?? "", /^\/login\?next=/, p);
for (const p of ["/app/log.data", "/coach/clients.data", "/coach/clients.data?_routes=routes%2Fcoach%2Fclients", "/app/log.data?_routes=routes%2Fapp%2Flog"])
  assert.match(await (await get(p)).text(), /SingleFetchRedirect|login/, p);
console.log("ok  signed out, every private page and its data lead to the sign-in page");

const client = await seat("client"), other = await seat("client");
for (const p of pages) assert.equal((await get(p, client)).status, 200, p);
for (const p of [...coachPages, "/admin"]) assert.equal((await get(p, client)).status, 403, p);
assert.equal((await post("/coach/schedule", { intent: "off", day: "2027-06-01" }, client)).status, 403);
assert.equal((await post("/admin", { email: "x@example.com", trainer: "hana-sato" }, client)).status, 403);
console.log("ok  a client can't open or post to the trainer's side or trainer access");

const mine = JSON.parse(await (await get("/app/export", client)).text()), theirs = JSON.parse(await (await get("/app/export", other)).text());
const [{ id: me }] = sql(`SELECT id FROM users WHERE email = '${mine.account.email}'`), [{ id: them }] = sql(`SELECT id FROM users WHERE email = '${theirs.account.email}'`);
const theirWorkout = theirs.workouts[0].id;
assert.equal((await get(`/app/log/${theirWorkout}`, client)).status, 404);
assert.equal((await post(`/app/log/${theirWorkout}`, { intent: "delete" }, client)).status, 404);
const set = { day: "2026-12-01", title: "Taken over", entries: '[{"exercise":"Back squat","sets":[{"reps":1,"kg":1}]}]' };
assert.equal((await post("/app/log/new", { ...set, key: theirWorkout }, client)).status, 400);
const theirSession = sql(`SELECT id FROM appointments WHERE user_id = '${them}' AND status = 'booked' ORDER BY starts_at DESC`)[0].id;
for (const intent of ["move", "cancel"]) assert.ok((await post("/app/sessions", { intent, id: theirSession, slot: "2027-01-04T09:00:00.000Z" }, client)).status >= 400);
assert.equal((await post("/app/messages", { intent: "send", body: "hi", with: theirs.sessions[0].trainer_id, trainer: theirs.sessions[0].trainer_id }, client)).status === 200 && sql(`SELECT 1 FROM messages WHERE user_id = '${me}' AND trainer_id = '${theirs.sessions[0].trainer_id}'`).length, 0);
const after = JSON.parse(await (await get("/app/export", other)).text());
assert.deepEqual([after.workouts, after.sessions, after.messages], [theirs.workouts, theirs.sessions, theirs.messages]);
console.log("ok  someone else's workouts, sessions and messages can't be read or changed");

const key = crypto.randomUUID();
for (const _ of [1, 2]) assert.ok((await post("/app/log/new", { ...set, title: "Sent twice", key }, client)).status < 400);
assert.equal(sql(`SELECT COUNT(*) n FROM workouts WHERE user_id = '${me}' AND title = 'Sent twice'`)[0].n, 1);
console.log("ok  a workout sent twice is saved once");

const [{ id: pack }] = sql(`SELECT id FROM bookings WHERE user_id = '${me}'`);
const slots = [...new Set([...(await (await get(`/app/sessions?book=${pack}`, client)).text()).matchAll(/20\d\d-\d\d-\d\dT\d\d:00:00\.000Z/g)].map((m) => m[0]))].filter((s) => Date.parse(s) > Date.now() + 2 * 86400_000).slice(-8);
assert.ok(slots.length > 4, "free times are offered");
await Promise.all(slots.map((slot) => post("/app/sessions", { intent: "book", id: pack, slot }, client)));
assert.equal(sql(`SELECT COUNT(*) n FROM appointments WHERE booking_id = '${pack}' AND status IN ('booked','completed','no_show')`)[0].n, 10);
console.log("ok  a pack of ten can't be stretched by booking many times at once");

const trainerOf = await seat("trainer", client);
assert.match((await get("/app", client)).headers.get("location") ?? "", /login/);
assert.equal((await get(`/coach/clients/${me}`, trainerOf)).status, 200);
for (const path of [`/coach/clients/${them}`, `/coach/clients/${them}.data`]) assert.equal((await get(path, trainerOf)).status, 404, path);
assert.equal((await post(`/coach/clients/${them}`, { intent: "note", body: "x" }, trainerOf)).status, 404);
assert.ok((await post("/coach/schedule", { intent: "cancel", id: theirSession }, trainerOf)).status >= 400);
console.log("ok  a trainer reaches only their own clients, and the old seat's session is dead");

const page = `/coach/clients/${me}.data?tab=training`;
const training = async () => /Back squat|Romanian|effort/.test(await (await get(page, trainerOf)).text());
assert.ok(await training(), "a shared log is shown");
sql(`UPDATE coaching SET share = 0 WHERE user_id = '${me}'`);
assert.ok(!(await training()), "nothing from the log is sent");
console.log("ok  when sharing stops, the trainer stops receiving the training log");
