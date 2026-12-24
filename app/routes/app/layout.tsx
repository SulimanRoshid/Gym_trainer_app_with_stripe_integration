import "../../styles/client.css";
import { BarChart3, Bell, CalendarDays, ClipboardList, Dumbbell, House, MessageCircle, UserRound } from "lucide-react";
import { Outlet } from "react-router";
import type { Route } from "./+types/layout";
import { Shell } from "../../components/shell";
import { clientContext, clientGuard } from "../../server/access.server";
import { myTrainers } from "../../server/training.server";

export const middleware: Route.MiddlewareFunction[] = [clientGuard];

export async function loader({ context }: Route.LoaderArgs) {
  const { user, trainers } = context.get(clientContext);
  const mine = await myTrainers(user.id);
  return { who: user.name || user.email, demo: !!user.demo_id, both: trainers.length > 0, unread: mine.reduce((n, t) => n + t.unread, 0) };
}
export default function ClientLayout({ loaderData: d }: Route.ComponentProps) {
  return (
    <Shell role="client" who={d.who} demo={d.demo} both={d.both} items={[
      { to: "/app", label: "Home", icon: House, end: true },
      { to: "/app/log", label: "Workouts", icon: Dumbbell },
      { to: "/app/sessions", label: "Sessions", icon: CalendarDays },
      { to: "/app/messages", label: "Messages", icon: MessageCircle, count: d.unread },
      { to: "/app/trends", label: "Trends", icon: BarChart3 },
      { to: "/app/plan", label: "Plan", icon: ClipboardList },
      { to: "/app/reminders", label: "Reminders", icon: Bell },
      { to: "/app/account", label: "Account", icon: UserRound },
    ]}><Outlet /></Shell>
  );
}
