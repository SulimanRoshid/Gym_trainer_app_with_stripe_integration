import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { dayKey, dayNum, longDate, month, time, weekday } from "../../lib/slots";
import { Problem } from "../shell";

export type Result = { error?: string | null; ok?: string };

/** One button that posts a few hidden fields without leaving the page. */
export function Act({ fields, children, className = "btn ghost small", label, disabled }: { fields: Record<string, string>; children: React.ReactNode; className?: string; label?: string; disabled?: boolean }) {
  const f = useFetcher<Result>();
  return (
    <f.Form method="post">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button className={className} aria-label={label} disabled={disabled || f.state !== "idle"}>{children}</button>
      <Problem>{f.data?.error}</Problem>
    </f.Form>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={`c-modal${wide ? " wide" : ""}`} aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && (
        <div>
          <div className="c-modal-head"><h2 id={id}>{title}</h2><button type="button" className="c-icon" aria-label="Close" onClick={onClose}><X aria-hidden /></button></div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Day, then time. Posts the chosen instant as `slot`. */
export function SlotPicker({ slots, slot, onPick }: { slots: string[]; slot: string | null; onPick: (s: string) => void }) {
  const days = new Map<string, string[]>();
  for (const s of slots) days.set(dayKey(s), [...(days.get(dayKey(s)) ?? []), s]);
  const [day, setDay] = useState<string | null>(null);
  const current = day && days.has(day) ? day : [...days.keys()][0];
  if (!current) return null;
  return (
    <div className="c-slots">
      <div className="days" role="group" aria-label="Day">
        {[...days].map(([k, [s]]) => (
          <button type="button" key={k} aria-label={longDate(s!)} aria-pressed={k === current} onClick={() => setDay(k)}>
            <small>{weekday(s!)}</small><b>{dayNum(s!)}</b><small>{month(s!)}</small>
          </button>
        ))}
      </div>
      <fieldset className="times"><legend className="sr">Time</legend>
        {days.get(current)!.map((s) => (
          <label key={s}><input type="radio" name="slot" value={s} required checked={slot === s} onChange={() => onPick(s)} /><span>{time(s)}</span></label>
        ))}
      </fieldset>
    </div>
  );
}
