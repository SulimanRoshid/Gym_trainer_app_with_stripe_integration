import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./styles/base.css";
import "./styles/app.css";
import { isRouteErrorResponse, Link, Links, Meta, Outlet, Scripts, ScrollRestoration, useRouteError } from "react-router";

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#08090a" />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <Meta />
        <Links />
      </head>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary() {
  const e = useRouteError();
  const status = isRouteErrorResponse(e) ? e.status : 500;
  if (status >= 500) console.error(e);
  const [title, body] =
    status === 404 ? ["That page isn't here", "The link may be old, or it may belong to someone else."]
    : status === 403 ? ["You don't have access to this", "This area is for trainers. If you should be able to see it, ask the owner to add you."]
    : ["Something went wrong", "Nothing has been charged by this page. Try again in a moment."];
  return (
    <main id="main" className="wrap empty">
      <h1>{title}</h1>
      <p>{body}</p>
      <Link className="btn" to="/">Go to the home page</Link>
    </main>
  );
}
