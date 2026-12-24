import { Check } from "lucide-react";
import { useRef, useState } from "react";
import { useFetcher } from "react-router";
import { Card, Problem } from "../shell";
import { plural, useDone, type Reply } from "./bits";

// Shown Monday first. Stored Sunday first.
const DAYS = [["Monday", 1], ["Tuesday", 2], ["Wednesday", 3], ["Thursday", 4], ["Friday", 5], ["Saturday", 6], ["Sunday", 0]] as const;
const HOURS = Array.from({ length: 17 }, (_, i) => i + 5);
const clock = (h: number) => `${String(h).padStart(2, "0")}:00`;
const keys = (week: number[][]) => new Set(week.flatMap((hours, d) => hours.map((h) => `${d}-${h}`)));

/** Weekday by hour toggles. One tab stop, then the arrow keys. Days run across on phones and down on wide screens. */
export function Hours({ week }: { week: number[][] }) {
  const f = useFetcher<Reply>(), grid = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(() => keys(week)), [at, setAt] = useState([0, 4]);
  const [saved, setSaved] = useState(false);
  const before = keys(week), changed = on.size !== before.size || [...on].some((k) => !before.has(k)), busy = f.state !== "idle";
  useDone(f, () => setSaved(true));
  const toggle = (k: string) => { setSaved(false); setOn((s) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; }); };
  const press = (e: React.KeyboardEvent, d: number, h: number) => {
    const across = getComputedStyle(grid.current!).gridAutoFlow.startsWith("row");
    const step = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
    let to: [number, number];
    if (step) to = across ? [d + step[0]!, h + step[1]!] : [d + step[1]!, h + step[0]!];
    else if (e.key === "Home") to = [d, 0];
    else if (e.key === "End") to = [d, HOURS.length - 1];
    else return;
    e.preventDefault();
    if (to[0] < 0 || to[0] >= DAYS.length || to[1] < 0 || to[1] >= HOURS.length) return;
    setAt(to);
    grid.current!.querySelector<HTMLInputElement>(`[value="${DAYS[to[0]]![1]}-${HOURS[to[1]]}"]`)?.focus();
  };
  return (
    <Card title="Weekly hours" aside={<span aria-live="polite">{plural(on.size, "start time")} a week</span>}>
      <p className="dim co-hint" id="hours-help">Pick the times clients can start a session. Changes apply to new bookings only, and sessions already booked stay. <span className="co-keys">With a keyboard, move with the arrow keys and press space to switch a time.</span></p>
      <f.Form method="post" className="co-stack">
        <input type="hidden" name="intent" value="hours" />
        <div ref={grid} className="co-hours" role="group" aria-label="Weekly hours, London time" aria-describedby="hours-help">
          <span aria-hidden />
          {HOURS.map((h) => <span key={h} className="hour" aria-hidden>{clock(h)}</span>)}
          {DAYS.map(([name, n], d) => [
            <span key={name} className="day" aria-hidden>{name.slice(0, 3)}</span>,
            ...HOURS.map((h, i) => (
              <label key={`${n}-${h}`} title={`${name} ${clock(h)}`}>
                <input type="checkbox" name="slot" value={`${n}-${h}`} aria-label={`${name} ${clock(h)}`} checked={on.has(`${n}-${h}`)} tabIndex={at[0] === d && at[1] === i ? 0 : -1}
                  onChange={() => toggle(`${n}-${h}`)} onFocus={() => setAt([d, i])} onKeyDown={(e) => press(e, d, i)} />
                <span><Check aria-hidden /></span>
              </label>
            )),
          ])}
        </div>
        {!busy && <Problem>{f.data?.error}</Problem>}
        <div className="acts">
          <button className="btn small" disabled={busy || !changed}>{busy ? "Saving" : "Save hours"}</button>
          {changed && !busy && <button type="button" className="btn small ghost" onClick={() => setOn(before)}>Undo changes</button>}
          <p className="dim" role="status">{saved && !changed ? "Hours saved." : changed && on.size === 0 ? "With no times picked, nobody can book you." : ""}</p>
        </div>
      </f.Form>
    </Card>
  );
}
