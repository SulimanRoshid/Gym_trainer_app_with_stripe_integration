import { Download } from "lucide-react";
import { useState } from "react";
import { data, redirect, useFetcher } from "react-router";
import type { Route } from "./+types/account";
import { dated, who, type Who } from "../../components/client/format";
import { keep } from "../../components/client/keep";
import { Act, Modal, type Result } from "../../components/client/parts";
import { Card, PageHead, Problem } from "../../components/shell";
import { londonDay } from "../../lib/slots";
import { clientContext } from "../../server/access.server";
import { clearCookie, devices, signOutOthers } from "../../server/session.server";
import { deleteAccount, myTrainers, saveProfile, setSharing } from "../../server/training.server";

export const meta: Route.MetaFunction = () => [{ title: "Account | gymapp" }];

export async function loader({ context, request }: Route.LoaderArgs) {
  const { user } = context.get(clientContext);
  const [mine, list] = await Promise.all([myTrainers(user.id), devices(user, request)]);
  const today = londonDay();
  return {
    name: user.name, email: user.demo_id ? null : user.email, goal: user.weekly_goal, demo: !!user.demo_id,
    trainers: mine.map((t) => ({ who: who(t.trainer_id), share: t.share, since: t.share_changed_at ? dated(londonDay(t.share_changed_at), today) : null })),
    devices: list.map((x) => ({ device: x.device, current: x.current, since: dated(londonDay(x.since), today) })),
  };
}
export async function action({ context, request }: Route.ActionArgs) {
  const { user } = context.get(clientContext);
  const form = await request.formData(), intent = form.get("intent");
  if (intent === "profile") {
    const error = await saveProfile(user.id, form);
    return error ? data<Result>({ error }, 400) : data<Result>({ ok: "Saved." });
  }
  if (intent === "share") {
    const id = String(form.get("trainer"));
    if (!(await myTrainers(user.id)).some((t) => t.trainer_id === id)) throw data(null, 404);
    await setSharing(user.id, id, form.get("on") === "1");
    return data<Result>({ ok: "Saved." });
  }
  if (intent === "others") {
    await signOutOthers(user, request);
    return data<Result>({ ok: "Signed out everywhere else." });
  }
  if (intent === "delete") {
    if (user.demo_id) return data<Result>({ error: "Demo accounts are deleted by themselves after a day." }, 403);
    if (String(form.get("confirm")).trim() !== "DELETE") return data<Result>({ error: "Type DELETE in capitals to confirm." }, 400);
    const error = await deleteAccount(user.id);
    if (error) return data<Result>({ error }, 409);
    // Unfinished workouts are kept in the browser, so they go too.
    return redirect("/", { headers: { "Set-Cookie": clearCookie("session"), "Clear-Site-Data": '"storage"' } });
  }
  throw data(null, 400);
}
export const clientAction = ({ serverAction }: Route.ClientActionArgs) => keep(() => serverAction());

export default function AccountPage({ loaderData: d }: Route.ComponentProps) {
  const profile = useFetcher<Result>(), gone = useFetcher<Result>();
  const [ask, setAsk] = useState(false);
  const busy = profile.state !== "idle";
  return (
    <>
      <PageHead title="Account" sub={d.email} />
      <div className="c-two">
        <div className="c-stack">
          <Card title="About you">
            <profile.Form method="post" className="c-form">
              <input type="hidden" name="intent" value="profile" />
              <label className="field"><span>Name</span><input name="name" maxLength={60} autoComplete="name" defaultValue={d.name} /></label>
              <label className="field"><span>Weekly goal</span><select name="weekly_goal" defaultValue={d.goal}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n === 7 ? "Every day" : `${n} ${n === 1 ? "day" : "days"} a week`}</option>)}</select></label>
              <Problem>{busy ? null : profile.data?.error}</Problem>
              <div className="c-foot"><button className="btn" disabled={busy}>{busy ? "Saving" : "Save"}</button><p className="c-saved" role="status">{busy ? "" : profile.data?.ok}</p></div>
            </profile.Form>
          </Card>
          <Card title="Signed-in devices">
            <ul className="rows">{d.devices.map((x, i) => <li key={i}><div><b>{x.device}</b><small>Signed in {x.since}</small></div>{x.current && <span className="pill good">This device</span>}</li>)}</ul>
            {d.devices.length > 1 && <Act fields={{ intent: "others" }}>Sign out everywhere else</Act>}
          </Card>
        </div>
        <div className="c-stack">
          <Card title="Sharing">
            {!d.trainers.length && <p className="dim">When you train with someone, you can choose here to share your training log with them. It's off until you turn it on.</p>}
            {d.trainers.map((t) => <Share key={t.who.id} t={t} />)}
          </Card>
          <Card title="Your data">
            <p className="dim">Download everything we hold about you as a JSON file: workouts, body weight, goals, sessions, payments, messages and any notes your trainers have written about you.</p>
            <a className="btn ghost small c-left" href="/app/export" download><Download aria-hidden />Download my data</a>
            {!d.demo && <div className="c-danger">
              <p className="dim">Deleting your account removes your training log, goals, reminders and messages for good.</p>
              <button type="button" className="btn bad small" onClick={() => setAsk(true)}>Delete account</button>
            </div>}
          </Card>
        </div>
      </div>
      {!d.demo && (
        <Modal open={ask} onClose={() => setAsk(false)} title="Delete your account?">
          <gone.Form method="post">
            <input type="hidden" name="intent" value="delete" />
            <p>Your training log, goals, reminders and messages are removed for good, and unused sessions are lost. We keep a record of payments without your name or email. Download your data first if you want a copy.</p>
            <label className="field"><span>Type DELETE to confirm</span><input name="confirm" required autoComplete="off" autoCapitalize="characters" spellCheck={false} /></label>
            <Problem>{gone.state === "idle" ? gone.data?.error : null}</Problem>
            <div className="acts"><button className="btn bad" disabled={gone.state !== "idle"}>{gone.state !== "idle" ? "Deleting" : "Delete account"}</button><button type="button" className="btn ghost" onClick={() => setAsk(false)}>Keep my account</button></div>
          </gone.Form>
        </Modal>
      )}
    </>
  );
}

function Share({ t }: { t: { who: Who; share: boolean; since: string | null } }) {
  const f = useFetcher<Result>(), on = f.formData ? f.formData.get("on") === "1" : t.share;
  return (
    <f.Form method="post" className="c-share">
      <input type="hidden" name="intent" value="share" /><input type="hidden" name="trainer" value={t.who.id} /><input type="hidden" name="on" value={on ? "0" : "1"} />
      <div>
        <b id={`s-${t.who.id}`}>Share your training log with {t.who.name}</b>
        <p id={`d-${t.who.id}`}>{on ? `${t.who.first} can see your workouts, body weight and goals.` : `${t.who.first} can't see your log. If you turn this on, they'll see your workouts, body weight and goals.`} You can turn it off at any time.{t.since && f.state === "idle" ? ` ${on ? "On" : "Off"} since ${t.since}.` : ""}</p>
      </div>
      <button className="c-switch" role="switch" aria-checked={on} aria-labelledby={`s-${t.who.id}`} aria-describedby={`d-${t.who.id}`}><i aria-hidden /></button>
    </f.Form>
  );
}
