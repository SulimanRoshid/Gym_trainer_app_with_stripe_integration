import { env } from "cloudflare:workers";
import { data, redirect } from "react-router";
import type { Route } from "./+types/demo";
import { createDemo, demoUser } from "../server/demo.server";
import { currentUser, openSession } from "../server/session.server";

/** Opens a demo, or changes seat inside the one you're already in. */
export async function action({ request }: Route.ActionArgs) {
  const side = (await request.formData()).get("as") === "trainer" ? "trainer" : "client";
  let id = (await currentUser(request))?.demo_id ?? null;
  if (!id) {
    const { success } = await env.DEMO_LIMIT.limit({ key: request.headers.get("cf-connecting-ip") ?? "local" });
    id = success ? await createDemo() : null;
    if (!id) throw data(null, 429);
  }
  const user = await demoUser(id, side);
  if (!user) throw data(null, 404);
  return redirect(side === "trainer" ? "/coach" : "/app", { headers: { "Set-Cookie": await openSession(user, request) } });
}
export const loader = () => redirect("/login");
