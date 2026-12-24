import assert from "node:assert/strict";
import test from "node:test";
import { addDays, londonDay, weekStart } from "../app/lib/slots.ts";
import { lastTime, oneRepMax, readEntries, readPlan, streak, strength, tracked, volume, weekly } from "../app/lib/training.ts";

const log = (day, sets = [{ reps: 5, kg: 100 }], exercise = "Back squat") => ({ id: day, day, title: "x", entries: [{ exercise, sets }], minutes: null, effort: null, note: "", created_at: 0 });

test("weeks start on Monday and days roll over years and clock changes", () => {
  assert.equal(weekStart("2026-12-24"), "2026-12-21");
  assert.equal(weekStart("2026-12-27"), "2026-12-21");
  assert.equal(weekStart("2026-12-28"), "2026-12-28");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2027-03-28", 1), "2027-03-29");
  assert.equal(londonDay("2027-06-30T23:30:00Z"), "2027-07-01");
});
test("one-rep max is only estimated where it means something", () => {
  assert.equal(oneRepMax({ reps: 1, kg: 100 }), 100);
  assert.equal(Math.round(oneRepMax({ reps: 10, kg: 60 })), 80);
  assert.equal(oneRepMax({ reps: 11, kg: 60 }), null);
  assert.equal(oneRepMax({ reps: 5, kg: null }), null);
});
test("a streak survives an unfinished week but not a missed one", () => {
  const today = "2026-12-24", w = [log("2026-12-21"), log("2026-12-14"), log("2026-12-15"), log("2026-12-07"), log("2026-12-08")];
  assert.equal(streak(w, today, 2), 2);
  assert.equal(streak([...w, log("2026-12-22")], today, 2), 3);
  assert.equal(streak(w.slice(0, 1).concat(w.slice(3)), today, 2), 0);
  assert.equal(streak([log("2026-12-22"), log("2026-12-22")], today, 2), 0, "two workouts on one day count as one day");
  assert.equal(streak([], today, 3), 0);
});
test("weekly totals include quiet weeks", () => {
  const rows = weekly([log("2026-12-24"), log("2026-12-08")], "2026-12-24", 3, volume);
  assert.deepEqual(rows.map((r) => [r.week, r.value]), [["2026-12-07", 500], ["2026-12-14", 0], ["2026-12-21", 500]]);
});
test("strength keeps the best set of each day, and last time is the newest", () => {
  const w = [log("2026-12-20", [{ reps: 3, kg: 110 }]), log("2026-12-10", [{ reps: 5, kg: 100 }, { reps: 5, kg: 90 }])];
  assert.deepEqual(strength(w, "Back squat").map((p) => p.day), ["2026-12-10", "2026-12-20"]);
  assert.equal(strength(w, "Back squat")[0].value, 116.5);
  assert.deepEqual(lastTime(w)["Back squat"], [{ reps: 3, kg: 110 }]);
  assert.deepEqual(tracked(w), ["Back squat"]);
});
test("form input is checked, and hostile input is refused", () => {
  assert.deepEqual(readEntries('[{"exercise":" Back  squat ","sets":[{"reps":"5","kg":"82.5"},{"reps":"","kg":""}]}]'), [{ exercise: "Back squat", sets: [{ reps: 5, kg: 82.5 }] }]);
  assert.deepEqual(readEntries("[]"), []);
  for (const bad of ["{}", "nope", '[{"exercise":"x","sets":[{"reps":-1}]}]', '[{"exercise":"x","sets":[{"reps":5,"kg":9999}]}]', '[{"exercise":"x"}]', "[null]", JSON.stringify(Array(21).fill({ exercise: "x", sets: [] })), '[{"exercise":"x","sets":[{"reps":"1e999"}]}]'])
    assert.equal(readEntries(bad), null, bad);
  assert.equal(readPlan("[]"), null);
  assert.deepEqual(readPlan('[{"exercise":"Plank","sets":3,"reps":30,"kg":null}]'), [{ exercise: "Plank", sets: 3, reps: 30, kg: null }]);
});
