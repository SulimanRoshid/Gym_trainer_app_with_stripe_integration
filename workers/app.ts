import { createRequestHandler } from "react-router";
import { tick } from "../app/server/cron.server";
const handler = createRequestHandler(() => import("virtual:react-router/server-build"), import.meta.env.MODE);
const LOCAL = ["127.0.0.1", "localhost"];
export default {
  async fetch(request: Request) {
    const url = new URL(request.url);
    const www = url.hostname.startsWith("www.");
    if (www || (url.protocol === "http:" && !LOCAL.includes(url.hostname))) {
      url.protocol = "https:";
      if (www) url.hostname = url.hostname.slice(4);
      return Response.redirect(url.href, 301);
    }
    // Stripe's webhook proves itself with a signature. Everything else that writes must come from our own pages.
    if (!["GET", "HEAD"].includes(request.method) && url.pathname !== "/api/stripe/webhook" && request.headers.get("Origin") !== url.origin)
      return new Response("Invalid origin", { status: 403 });
    const upstream = await handler(request);
    const response = new Response(upstream.body, upstream);
    const h = response.headers;
    h.set("Referrer-Policy", "strict-origin");
    h.set("X-Frame-Options", "DENY");
    h.set("X-Content-Type-Options", "nosniff");
    if (url.protocol === "https:") h.set("Strict-Transport-Security", "max-age=31536000");
    // Private by default: only these pages may be cached or indexed, and only for people who aren't signed in.
    if (!/^\/(trainers\/[a-z-]+)?$/.test(url.pathname) || /(?:^|;\s*)session=/.test(request.headers.get("Cookie") ?? "")) {
      h.set("Cache-Control", "private, no-store");
      h.set("X-Robots-Tag", "noindex, nofollow");
    }
    return response;
  },
  async scheduled() {
    await tick();
  },
} satisfies ExportedHandler<Env>;
