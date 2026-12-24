/**
 * Authorisation. Every signed-in page sits under a layout whose middleware calls one of the guards here, and reads
 * who is asking from the context. A page that forgot its guard has no context to read, so it fails closed.
 *
 * Three rules decide what anyone can see:
 *  1. A client reaches only rows with their own user_id.
 *  2. A trainer reaches a client only through a coaching row for that trainer, and their training log only while
 *     the client is sharing it.
 *  3. The owner can grant and remove trainer access. Being the owner opens nobody's data.
 */
import { env } from "cloudflare:workers";
import { createContext, data, redirect, type RouterContextProvider } from "react-router";
import { trainer, type Trainer } from "../lib/trainers";
import { currentUser, type User } from "./session.server";

export type Actor = { user: User; trainers: string[]; owner: boolean };
/** A trainer's working scope. Trainer queries take this, never a bare id from a URL. */
export type Coach = { user: User; id: string; trainer: Trainer };

export const clientContext = createContext<Actor>();
export const coachContext = createContext<Coach>();

export async function actor(request: Request): Promise<Actor | null> {
  const user = await currentUser(request);
  if (!user) return null;
  const { results } = await env.DB.prepare("SELECT trainer_id FROM trainer_access WHERE user_id = ? ORDER BY granted_at").bind(user.id).all<{ trainer_id: string }>();
  return { user, trainers: results.map((r) => r.trainer_id), owner: !user.demo_id && !!env.OWNER_EMAIL && user.email === env.OWNER_EMAIL.trim().toLowerCase() };
}

export async function requireUser(request: Request) {
  const a = await actor(request);
  if (a) return a;
  const url = new URL(request.url);
  throw redirect(`/login?next=${encodeURIComponent(url.pathname.replace(/\.data$/, "") + (request.method === "GET" ? url.search.replace(/[?&]_routes=[^&]*/, "") : ""))}`);
}
export async function requireCoach(request: Request): Promise<Coach> {
  const a = await requireUser(request);
  const id = a.trainers[0];
  const t = trainer(id);
  if (!id || !t) throw data(null, 403);
  return { user: a.user, id, trainer: t };
}
export async function requireOwner(request: Request) {
  const a = await requireUser(request);
  if (!a.owner) throw data(null, 403);
  return a;
}

type Guard = { request: Request; context: Readonly<RouterContextProvider> };
export const clientGuard = async ({ request, context }: Guard) => { context.set(clientContext, await requireUser(request)); };
export const coachGuard = async ({ request, context }: Guard) => { context.set(coachContext, await requireCoach(request)); };

export type Client = { id: string; name: string; email: string; weekly_goal: number; share: boolean; since: number };
/** The only way from a trainer to a client. Someone else's client is a 404, so ids can't be probed. */
export async function clientOf(coach: Coach, userId: string | undefined): Promise<Client> {
  const row = await env.DB.prepare(
    "SELECT u.id, u.name, u.email, u.weekly_goal, c.share, c.started_at since FROM coaching c JOIN users u ON u.id = c.user_id WHERE c.trainer_id = ? AND c.user_id = ?",
  ).bind(coach.id, userId ?? "").first<Omit<Client, "share"> & { share: number }>();
  if (!row) throw data(null, 404);
  return { ...row, share: row.share === 1 };
}

export const audit = (userId: string | null, action: string, subject = "") =>
  env.DB.prepare("INSERT INTO audit (id, at, user_id, action, subject) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), Date.now(), userId, action, subject);
