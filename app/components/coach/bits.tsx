import { Check, CircleAlert, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { data, useFetcher } from "react-router";
import type { Session } from "../../server/coaching.server";
import { shortDay } from "../../lib/slots";
import { Problem } from "../shell";

/** What every action here answers with. An error keeps the form as it was; a note is shown beside a success. */
export type Reply = { error: string | null; note?: string | null };
export const reply = (error: string | null, note?: string | null) => (error ? data<Reply>({ error }, 400) : data<Reply>({ error: null, note }));
export const UNKNOWN = "That didn't work. Reload the page and try again.";

/** The parts of a session a page shows. Clients without a name go by their email. */
export const brief = (s: Session) => ({ id: s.id, starts_at: s.starts_at, status: s.status, client: s.user_id, name: s.client_name || s.client_email || "No account linked" });
export type Brief = ReturnType<typeof brief>;
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
export const dated = (day: string) => `${shortDay(day)} ${day.slice(0, 4)}`;

/** Runs once each time a fetcher finishes without an error. */
export function useDone(f: { state: string; data?: Reply }, then: () => void) {
  const was = useRef(f.state);
  useEffect(() => {
    if (was.current !== "idle" && f.state === "idle" && f.data && !f.data.error) then();
    was.current = f.state;
  });
}
/** Starts from the server's clock, so both sides render the same, then keeps up while the page is open. */
export function useNow(server: number) {
  const [now, setNow] = useState(server);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [server]);
  return now;
}

/** Done, no-show and undo for one session. The choice shows at once and goes back if the server says no. */
export function Mark({ id, name, status, onMark }: { id: string; name: string; status: Brief["status"]; onMark?: (status: Brief["status"]) => void }) {
  const f = useFetcher<Reply>(), box = useRef<HTMLDivElement>(null);
  const busy = f.state !== "idle", shown = String(f.formData?.get("status") ?? status);
  useDone(f, () => box.current?.querySelector("button")?.focus());
  return (
    <div className="co-mark" ref={box}>
      {f.data?.error && !busy && <Problem>{f.data.error}</Problem>}
      <f.Form method="post" onSubmit={(e) => onMark?.((e.nativeEvent as SubmitEvent & { submitter: HTMLButtonElement }).submitter.value as Brief["status"])}>
        <input type="hidden" name="intent" value="mark" /><input type="hidden" name="id" value={id} />
        {shown === "booked" ? <>
          <button className="btn small ghost" name="status" value="completed" aria-label={`Done, ${name}`} disabled={busy}><Check aria-hidden />Done</button>
          <button className="btn small ghost" name="status" value="no_show" aria-label={`No-show, ${name}`} disabled={busy}><X aria-hidden />No-show</button>
        </> : <>
          <Status status={shown} />
          <button className="link co-undo" name="status" value="booked" aria-label={`Undo for ${name}`} disabled={busy}>Undo</button>
        </>}
      </f.Form>
    </div>
  );
}
export function Status({ status }: { status: string }) {
  if (status === "completed") return <span className="pill good"><Check aria-hidden />Done</span>;
  if (status === "no_show") return <span className="pill bad"><X aria-hidden />No-show</span>;
  return <span className="pill">Booked</span>;
}

/** A button that asks first. The dialog's form posts `fields`. */
export function Confirm({ children, label, className = "btn small ghost", title, body, yes, no = "Keep it", fields }: {
  children: React.ReactNode; label?: string; className?: string; title: string; body: React.ReactNode; yes: string; no?: string; fields: Record<string, string>;
}) {
  const box = useRef<HTMLDialogElement>(null), f = useFetcher<Reply>(), id = useId(), busy = f.state !== "idle";
  useDone(f, () => box.current?.close());
  return (
    <>
      <button type="button" className={className} aria-label={label} title={label} onClick={() => box.current?.showModal()}>{children}</button>
      <dialog ref={box} aria-labelledby={id} className="co-dialog">
        <h2 id={id}>{title}</h2>
        <p>{body}</p>
        {!busy && <Problem>{f.data?.error}</Problem>}
        <f.Form method="post" className="acts">
          {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <button type="button" className="btn small ghost" onClick={() => box.current?.close()}>{no}</button>
          <button className="btn small bad" disabled={busy}>{busy ? "One moment" : yes}</button>
        </f.Form>
      </dialog>
    </>
  );
}
export const CancelSession = ({ id, name, when }: { id: string; name: string; when: string }) => (
  <Confirm className="btn small ghost" label={`Cancel ${name}, ${when}`} title="Cancel this session?" yes="Cancel session" fields={{ intent: "cancel", id }}
    body={<><b>{name}</b>, {when}. The session goes back in their pack. We'll message and email them for you.</>}>Cancel</Confirm>
);
/** Why a client needs attention, always in words. */
export const Reasons = ({ of }: { of: string[] }) => <span className="co-pills">{of.map((r) => <span key={r} className="pill warn"><CircleAlert aria-hidden />{r}</span>)}</span>;
