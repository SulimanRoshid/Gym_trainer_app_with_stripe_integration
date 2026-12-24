import type { Route } from "./+types/webhook";
import { webhook } from "../server/bookings.server";
export const action = ({ request }: Route.ActionArgs) => webhook(request);
export const loader = () => new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
