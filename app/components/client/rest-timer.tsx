import { X } from "lucide-react";
import { useEffect, useState } from "react";

export type Rest = { ends: number; total: number };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Counts down between sets. It works from the end time, so it's right after the phone has been locked. */
export function RestTimer({ rest, onChange }: { rest: Rest; onChange: (r: Rest | null) => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const i = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(i);
  }, [rest.ends]);
  const left = Math.max(0, Math.ceil((rest.ends - now) / 1000)), over = left === 0;
  const shift = (s: number) => {
    onChange({ total: Math.min(900, Math.max(15, rest.total + s)), ends: Math.max(Date.now(), rest.ends + s * 1000) });
  };
  return (
    <div className={`c-rest${over ? " over" : ""}`}>
      <i aria-hidden style={{ transform: `scaleX(${Math.min(1, left / rest.total)})` }} />
      <p><small>{over ? "Rest over" : "Rest"}</small><b role="timer" aria-label="Rest left">{clock(left)}</b></p>
      <div>
        {!over && <><button type="button" onClick={() => shift(-15)} aria-label="15 seconds less rest">-15</button><button type="button" onClick={() => shift(15)} aria-label="15 seconds more rest">+15</button></>}
        <button type="button" onClick={() => onChange(null)}>{over ? <><X aria-hidden /><span className="sr">Close timer</span></> : "Skip"}</button>
      </div>
      <span className="sr" role="status">{over ? "Rest over. Start your next set." : ""}</span>
    </div>
  );
}
