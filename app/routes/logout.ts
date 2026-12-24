import { redirect } from "react-router";
import type { Route } from "./+types/logout";
import { signOut } from "../server/session.server";
export const action = async ({ request }: Route.ActionArgs) => redirect("/", { headers: { "Set-Cookie": await signOut(request) } });
export const loader = () => redirect("/");
