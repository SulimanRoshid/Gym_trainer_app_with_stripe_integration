import assert from "node:assert/strict";
import test from "node:test";
import { london, offered, time } from "../app/lib/slots.ts";
import { TRAINERS, PRICES } from "../app/lib/trainers.ts";

test("London hours convert correctly in winter and summer", () => {
  assert.equal(london(2027, 1, 15, 9).toISOString(), "2027-01-15T09:00:00.000Z");
  assert.equal(london(2027, 7, 15, 9).toISOString(), "2027-07-15T08:00:00.000Z");
});
test("slots keep their local hour across the spring clock change", () => {
  const t = TRAINERS[0];
  const hours = new Set(t.week.flat().map((h) => String(h).padStart(2, "0") + ":00"));
  for (const s of offered(t, new Date("2027-03-20T00:00:00Z"))) assert.ok(hours.has(time(s)), s);
});
test("no slot is offered at short notice, and every trainer has some", () => {
  const now = new Date("2026-12-24T12:00:00Z");
  for (const t of TRAINERS) {
    const s = offered(t, now);
    assert.ok(s.length > 5, t.id);
    assert.ok(s.every((x) => new Date(x) - now >= 12 * 3600_000));
    assert.equal(new Set(s).size, s.length);
  }
});
test("packs cost less per session than singles", () => {
  for (const p of Object.values(PRICES)) assert.ok(p[1] > p[5] / 5 && p[5] / 5 > p[10] / 10);
});
test("nothing is offered on Christmas Day, Boxing Day or New Year's Day", () => {
  for (const t of TRAINERS)
    for (const s of offered(t, new Date("2026-12-24T00:00:00Z"))) assert.ok(!/(12-25|12-26|01-01)T/.test(s), s);
});
