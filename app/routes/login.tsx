import { env } from "cloudflare:workers";
import { data, Form, redirect } from "react-router";
import type { Route } from "./+types/login";
import { EmailCode } from "../components/email-code";
import { actor } from "../server/access.server";
import { checkCode, pendingCode, sendCode } from "../server/email.server";
import { clearCookie, flowCookie, readCookie, safeNext, signIn, token } from "../server/session.server";

export const meta: Route.MetaFunction = () => [{ title: "Sign in | gymapp" }];

export async function loader({ request }: Route.LoaderArgs) {
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  const a = await actor(request);
  if (a) throw redirect(next ?? (a.trainers.length ? "/coach" : "/app"));
  const flow = readCookie(request, "flow");
  return { next, sentTo: flow ? ((await pendingCode(`login:${flow}`))?.email ?? null) : null };
}
export async function action({ request }: Route.ActionArgs) {
  const { success } = await env.EMAIL_LIMIT.limit({ key: request.headers.get("cf-connecting-ip") ?? "local" });
  if (!success) return data({ error: "That's a lot of attempts. Wait a minute, then try again." }, 429);
  const form = await request.formData();
  const next = safeNext(form.get("next"));
  const back = `/login${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  // The code only works in the browser that asked for it.
  const flow = readCookie(request, "flow");
  if (form.get("intent") === "send") {
    const id = flow ?? token();
    const r = await sendCode(`login:${id}`, form.get("email"));
    return r.ok ? redirect(back, { headers: { "Set-Cookie": flowCookie(id) } }) : data({ error: r.error }, 400);
  }
  if (!flow) return data({ error: "That code has expired. Send a new one." }, 400);
  const r = await checkCode(`login:${flow}`, form.get("code"));
  if (!r.ok) return data({ error: r.error }, 400);
  const { user, cookie } = await signIn(r.email, request);
  const coach = await env.DB.prepare("SELECT 1 FROM trainer_access WHERE user_id = ?").bind(user.id).first();
  const headers = new Headers({ "Set-Cookie": cookie });
  headers.append("Set-Cookie", clearCookie("flow"));
  return redirect(next ?? (coach ? "/coach" : "/app"), { headers });
}

export default function Login({ loaderData: d, actionData }: Route.ComponentProps) {
  return (
    <div className="wrap login">
      <EmailCode sentTo={d.sentTo} error={actionData?.error} title="Sign in" intro="We'll email you a six-digit code. If you're new, this creates your account." next={d.next ?? undefined} />
      <section className="panel try">
        <h2>Just looking?</h2>
        <p className="dim">Open a private demo filled with sample data. No email needed, and it's deleted after a day.</p>
        <Form method="post" action="/demo" className="acts">
          <button className="btn ghost" name="as" value="client">Try as a client</button>
          <button className="btn ghost" name="as" value="trainer">Try as a trainer</button>
        </Form>
      </section>
    </div>
  );
}
