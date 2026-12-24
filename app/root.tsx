import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./styles/base.css";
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

export function Header() {
  return (
    <header className="top">
      <Link to="/" className="logo" aria-label="gymapp home"><i aria-hidden />gymapp</Link>
      <nav><Link to="/#trainers">Trainers</Link><Link to="/#how">How it works</Link></nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <span className="logo"><i aria-hidden />gymapp</span>
      <p>Demo site. The trainers are fictional and payments run in Stripe test mode, so no money is taken. Never enter a real card.</p>
    </footer>
  );
}

export default function App() {
  return <><div className="demo" role="note"><b>Test mode</b> Sample trainers. No real money is taken.</div><Header /><main id="main"><Outlet /></main><Footer /></>;
}

export function ErrorBoundary() {
  const e = useRouteError();
  const missing = isRouteErrorResponse(e) && e.status === 404;
  if (!missing) console.error(e);
  return (
    <main id="main" className="wrap empty">
      <h1>{missing ? "That page isn't here" : "Something went wrong"}</h1>
      <p>{missing ? "The link may be old, or the trainer may have moved on." : "Nothing has been charged by this page. Try again in a moment."}</p>
      <Link className="btn" to="/">See all trainers</Link>
    </main>
  );
}
