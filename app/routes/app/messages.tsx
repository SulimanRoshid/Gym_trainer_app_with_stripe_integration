import { SendHorizontal } from "lucide-react";
import { Fragment, useEffect, useRef } from "react";
import { data, Link, redirect, useFetcher, useRevalidator } from "react-router";
import type { Route } from "./+types/messages";
import { dayName, iso, plural, who } from "../../components/client/format";
import { keep } from "../../components/client/keep";
import type { Result } from "../../components/client/parts";
import { Card, Empty, PageHead, Problem } from "../../components/shell";
import { londonDay, time } from "../../lib/slots";
import { clientContext } from "../../server/access.server";
import { readThread, send, thread } from "../../server/coaching.server";
import { myTrainers } from "../../server/training.server";

export const meta: Route.MetaFunction = () => [{ title: "Messages | gymapp" }];

/** The trainer in ?with=, or the newest one. Only ever one this person trains with. */
async function pick(userId: string, request: Request) {
  const mine = await myTrainers(userId), asked = new URL(request.url).searchParams.get("with");
  const t = asked ? mine.find((m) => m.trainer_id === asked) : mine[0];
  if (asked && !t) throw data(null, 404);
  return { mine, t };
}
export async function loader({ context, request }: Route.LoaderArgs) {
  const { user } = context.get(clientContext);
  const { mine, t } = await pick(user.id, request);
  if (!t) return { t: null, others: [], messages: [], unread: 0, today: londonDay() };
  // With several trainers the address says which one, so a new message never swaps the thread being read.
  if (mine.length > 1 && !new URL(request.url).searchParams.has("with")) throw redirect(`/app/messages?with=${(mine.find((m) => m.unread) ?? t).trainer_id}`);
  return {
    t: who(t.trainer_id), today: londonDay(), unread: t.unread,
    others: mine.length > 1 ? mine.map((m) => ({ id: m.trainer_id, name: who(m.trainer_id).name, unread: m.unread })) : [],
    messages: (await thread(t.trainer_id, user.id)).map((m) => ({ id: m.id, mine: !m.from_trainer, body: m.body, day: londonDay(m.created_at), at: iso(m.created_at) })),
  };
}
export async function action({ context, request }: Route.ActionArgs) {
  const { user } = context.get(clientContext);
  const { t } = await pick(user.id, request);
  if (!t) throw data(null, 404);
  const form = await request.formData();
  if (form.get("intent") === "read") {
    await readThread(t.trainer_id, user.id, false);
    return data<Result>({});
  }
  const error = await send(t.trainer_id, user.id, false, form);
  return error ? data<Result>({ error }, 400) : data<Result>({ ok: "Sent" });
}
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => keep(() => serverAction());

export default function MessagesPage({ loaderData: d }: Route.ComponentProps) {
  return (
    <>
      <PageHead title="Messages" />
      {d.others.length > 0 && (
        <nav className="c-tabs" aria-label="Trainers">
          {d.others.map((o) => <Link key={o.id} to={`?with=${o.id}`} aria-current={o.id === d.t?.id ? "page" : undefined}>{o.name}{o.unread > 0 && o.id !== d.t?.id && <em aria-label={plural(o.unread, "new message")}>{o.unread}</em>}</Link>)}
        </nav>
      )}
      {d.t ? <Thread key={d.t.id} d={{ ...d, t: d.t }} /> : <Card><Empty action={<Link className="btn" to="/#trainers">Choose a trainer</Link>}>Once you've booked a trainer you can message them here.</Empty></Card>}
    </>
  );
}

type Data = Route.ComponentProps["loaderData"];
function Thread({ d }: { d: Data & { t: NonNullable<Data["t"]> } }) {
  const sender = useFetcher<Result>(), reader = useFetcher<Result>();
  const { revalidate, state } = useRevalidator();
  const list = useRef<HTMLDivElement>(null), form = useRef<HTMLFormElement>(null);
  const newest = d.messages.at(-1)?.id, action = `/app/messages?with=${d.t.id}`;
  const sending = sender.state === "submitting" ? String(sender.formData?.get("body") ?? "").trim() : "";

  // Marked as read once it's on screen, never while the page is only being preloaded.
  const seen = useRef<string | undefined>(undefined);
  useEffect(() => {
    const mark = () => {
      if (!d.unread || document.hidden || seen.current === newest) return;
      seen.current = newest;
      void reader.submit({ intent: "read" }, { method: "post", action });
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [d.unread, newest]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [newest, sending]);
  useEffect(() => { if (sender.data?.ok) form.current?.reset(); }, [sender.data]);
  useEffect(() => {
    // Checks the connection first: a failed refresh would replace the page, and any message being written.
    const check = async () => {
      if (document.hidden || state !== "idle") return;
      const up = await fetch("/icon.svg", { method: "HEAD", cache: "no-store" }).then((r) => r.ok, () => false);
      if (up) void revalidate();
    };
    const i = setInterval(check, 20_000);
    return () => clearInterval(i);
  }, [state, revalidate]);

  return (
    <section className="panel c-thread" aria-label={`Messages with ${d.t.name}`}>
      <header><div><h2>{d.t.name}</h2><p className="fine">{d.t.place}</p></div></header>
      <div ref={list} className="c-msgs" role="log" aria-label="Conversation" tabIndex={0}>
        {!d.messages.length && !sending && <p className="dim">No messages yet. Ask {d.t.first} anything about your sessions or plan.</p>}
        {d.messages.map((m, i) => (
          <Fragment key={m.id}>
            {m.day !== d.messages[i - 1]?.day && <h3>{dayName(m.day, d.today)}</h3>}
            <div className={`c-msg${m.mine ? " mine" : ""}`}><p><span className="sr">{m.mine ? "You" : d.t.name}: </span>{m.body}</p><time dateTime={m.at}>{time(m.at)}</time></div>
          </Fragment>
        ))}
        {sending && <div className="c-msg mine wait"><p>{sending}</p><small>Sending</small></div>}
      </div>
      <sender.Form method="post" action={action} ref={form} className="c-send">
        <label className="field"><span className="sr">Message {d.t.first}</span>
          <textarea name="body" rows={1} maxLength={2000} required placeholder={`Message ${d.t.first}`} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.current?.requestSubmit(); } }} />
        </label>
        <button className="btn" disabled={sender.state !== "idle"}><SendHorizontal aria-hidden />Send</button>
        <Problem>{sender.state === "idle" ? sender.data?.error : null}</Problem>
      </sender.Form>
    </section>
  );
}
