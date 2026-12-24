import { env } from "cloudflare:workers";
import { data, Form } from "react-router";
import type { Route } from "./+types/admin";
import { listed, TRAINERS } from "../lib/trainers";
import { audit, requireOwner } from "../server/access.server";
import { cleanEmail } from "../server/email.server";

export const meta: Route.MetaFunction = () => [{ title: "Trainer access | gymapp" }];

export async function loader({ request }: Route.LoaderArgs) {
  await requireOwner(request);
  const { results } = await env.DB.prepare("SELECT t.user_id, t.trainer_id, u.email FROM trainer_access t JOIN users u ON u.id = t.user_id WHERE u.demo_id IS NULL ORDER BY t.trainer_id, u.email").all<{ user_id: string; trainer_id: string; email: string }>();
  return { access: results };
}
export async function action({ request }: Route.ActionArgs) {
  const { user } = await requireOwner(request);
  const form = await request.formData();
  const t = listed(String(form.get("trainer")));
  if (!t) throw data(null, 400);
  if (form.get("intent") === "remove") {
    const id = String(form.get("user"));
    // Signing them out makes the change immediate everywhere.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM trainer_access WHERE user_id = ? AND trainer_id = ?").bind(id, t.id),
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND user_id <> ?").bind(id, user.id),
      audit(user.id, "trainer-removed", `${id} ${t.id}`),
    ]);
    return { error: null };
  }
  const email = cleanEmail(form.get("email"));
  if (!email) return data({ error: "Enter a valid email address." }, 400);
  await env.DB.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?) ON CONFLICT (email) DO NOTHING").bind(crypto.randomUUID(), email, Date.now()).run();
  const target = (await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first<{ id: string }>())!;
  const other = await env.DB.prepare("SELECT trainer_id FROM trainer_access WHERE user_id = ? AND trainer_id <> ?").bind(target.id, t.id).first();
  if (other) return data({ error: "That person already runs another trainer's profile. Remove that first." }, 409);
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO trainer_access (user_id, trainer_id, granted_at) VALUES (?, ?, ?)").bind(target.id, t.id, Date.now()),
    audit(user.id, "trainer-granted", `${target.id} ${t.id}`),
  ]);
  return { error: null };
}

export default function Admin({ loaderData: { access }, actionData }: Route.ComponentProps) {
  return (
    <div className="wrap admin">
      <h1>Trainer access</h1>
      <p className="lead">Choose who can open each trainer's dashboard. They'll see that trainer's clients, sessions and sales.</p>
      <Form method="post" className="panel grant" key={access.length}>
        <label className="field"><span>Email</span><input name="email" type="email" required maxLength={254} autoComplete="off" /></label>
        <label className="field"><span>Trainer</span><select name="trainer">{TRAINERS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <button className="btn">Give access</button>
        {actionData?.error && <p className="alert" role="alert">{actionData.error}</p>}
      </Form>
      {access.length ? (
        <ul className="rows">
          {access.map((a) => (
            <li key={a.user_id + a.trainer_id}>
              <div><b>{listed(a.trainer_id)?.name ?? a.trainer_id}</b><small>{a.email}</small></div>
              <Form method="post"><input type="hidden" name="user" value={a.user_id} /><input type="hidden" name="trainer" value={a.trainer_id} /><button className="link" name="intent" value="remove">Remove</button></Form>
            </li>
          ))}
        </ul>
      ) : <p className="dim">Nobody has trainer access yet.</p>}
    </div>
  );
}
