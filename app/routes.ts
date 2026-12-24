import { index, layout, prefix, route, type RouteConfig } from "@react-router/dev/routes";
export default [
  layout("routes/site.tsx", [
    index("routes/home.tsx"),
    route("trainers/:id", "routes/trainer.tsx"),
    route("checkout/:id", "routes/checkout.tsx"),
    route("booking/:id", "routes/booking.tsx"),
    route("login", "routes/login.tsx"),
    route("admin", "routes/admin.tsx"),
  ]),
  route("booking/:id/calendar.ics", "routes/calendar.ts"),
  route("logout", "routes/logout.ts"),
  route("demo", "routes/demo.ts"),
  route("api/stripe/webhook", "routes/webhook.ts"),
  // Everything below is guarded by its layout's middleware.
  layout("routes/app/layout.tsx", prefix("app", [
    index("routes/app/overview.tsx"),
    route("log", "routes/app/log.tsx"),
    route("log/new", "routes/app/workout.tsx", { id: "workout-new" }),
    route("log/:id", "routes/app/workout.tsx", { id: "workout-edit" }),
    route("trends", "routes/app/trends.tsx"),
    route("plan", "routes/app/plan.tsx"),
    route("sessions", "routes/app/sessions.tsx"),
    route("reminders", "routes/app/reminders.tsx"),
    route("messages", "routes/app/messages.tsx"),
    route("account", "routes/app/account.tsx"),
    route("export", "routes/app/export.ts"),
  ])),
  layout("routes/coach/layout.tsx", prefix("coach", [
    index("routes/coach/today.tsx"),
    route("clients", "routes/coach/clients.tsx"),
    route("clients/:id", "routes/coach/client.tsx"),
    route("schedule", "routes/coach/schedule.tsx"),
    route("plans", "routes/coach/plans.tsx"),
    route("earnings", "routes/coach/earnings.tsx"),
  ])),
] satisfies RouteConfig;
