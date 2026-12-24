import { index, route, type RouteConfig } from "@react-router/dev/routes";
export default [
  index("routes/home.tsx"),
  route("trainers/:id", "routes/trainer.tsx"),
  route("checkout/:id", "routes/checkout.tsx"),
  route("booking/:id", "routes/booking.tsx"),
  route("booking/:id/calendar.ics", "routes/calendar.ts"),
  route("api/stripe/webhook", "routes/webhook.ts"),
] satisfies RouteConfig;
