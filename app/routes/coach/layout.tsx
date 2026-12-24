import "../../styles/coach.css";
import { Banknote, CalendarDays, ClipboardList, Sun, Users } from "lucide-react";
import { Outlet } from "react-router";
import type { Route } from "./+types/layout";
import { Shell } from "../../components/shell";
import { coachContext, coachGuard } from "../../server/access.server";
import { clients } from "../../server/coaching.server";

export const middleware: Route.MiddlewareFunction[] = [coachGuard];

export async function loader({ context }: Route.LoaderArgs) {
  const coach = context.get(coachContext);
  return { who: coach.trainer.name, demo: !!coach.user.demo_id, unread: (await clients(coach)).reduce((n, c) => n + c.unread, 0) };
}
export default function CoachLayout({ loaderData: d }: Route.ComponentProps) {
  return (
    <Shell role="trainer" who={d.who} demo={d.demo} both items={[
      { to: "/coach", label: "Today", icon: Sun, end: true },
      { to: "/coach/clients", label: "Clients", icon: Users, count: d.unread },
      { to: "/coach/schedule", label: "Schedule", icon: CalendarDays },
      { to: "/coach/plans", label: "Plans", icon: ClipboardList },
      { to: "/coach/earnings", label: "Earnings", icon: Banknote },
    ]}><Outlet /></Shell>
  );
}
