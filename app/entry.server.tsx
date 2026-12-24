import { ServerRouter, type EntryContext } from "react-router";
import { renderToReadableStream } from "react-dom/server";
export default async function handle(request: Request, status: number, headers: Headers, context: EntryContext) {
  const nonce = crypto.randomUUID();
  const body = await renderToReadableStream(<ServerRouter context={context} url={request.url} nonce={nonce} />, { nonce });
  headers.set("Content-Type", "text/html; charset=utf-8");
  // Vite's development client injects its own inline scripts.
  if (!import.meta.env.DEV)
    headers.set(
      "Content-Security-Policy",
      `default-src 'self'; script-src 'self' 'nonce-${nonce}' https://js.stripe.com https://*.js.stripe.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://*.stripe.com; font-src 'self' data:; connect-src 'self' https://api.stripe.com https://*.stripe.com https://*.link.com; frame-src https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://*.link.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`,
    );
  return new Response(body, { status, headers });
}
