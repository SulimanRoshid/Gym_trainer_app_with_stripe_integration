import { Link, Outlet } from "react-router";
import type { Route } from "./+types/site";
import { actor } from "../server/access.server";

export async function loader({ request }: Route.LoaderArgs) {
  const a = await actor(request);
  return { home: a ? (a.trainers.length ? "/coach" : "/app") : null, owner: !!a?.owner };
}
export default function Site({ loaderData: d }: Route.ComponentProps) {
  return (
    <>
      <div className="demo" role="note"><b>Test mode</b> Sample trainers. No real money is taken.</div>
      <header className="top">
        <Link to="/" className="logo" aria-label="gymapp home"><i aria-hidden />gymapp</Link>
        <nav>
          <Link to="/#trainers">Trainers</Link>
          {d.owner && <Link to="/admin">Access</Link>}
          <Link to={d.home ?? "/login"} className="cta">{d.home ? "Dashboard" : "Sign in"}</Link>
        </nav>
      </header>
      <main id="main"><Outlet /></main>
      <footer className="foot">
        <span className="logo"><i aria-hidden />gymapp</span>
        <p>Demo site. The trainers are fictional and payments run in Stripe test mode, so no money is taken. Never enter a real card.</p>
      </footer>
    </>
  );
}
