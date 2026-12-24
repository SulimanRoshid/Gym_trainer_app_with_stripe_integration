import type { LucideIcon } from "lucide-react";
import { Ellipsis, LogOut, Repeat } from "lucide-react";
import { useEffect, useState } from "react";
import { Form, Link, NavLink, useLocation, useNavigation } from "react-router";

export type NavItem = { to: string; label: string; icon: LucideIcon; count?: number; end?: boolean };

/** The signed-in frame: a sidebar on wide screens, a bottom bar on phones. */
export function Shell({ items, who, role, demo, both, children }: { items: NavItem[]; who: string; role: "client" | "trainer"; demo: boolean; both: boolean; children: React.ReactNode }) {
  const busy = useNavigation().state === "loading";
  const { pathname } = useLocation();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [pathname]);
  // A phone's bar fits five. Anything past that goes behind "More".
  const cut = items.length > 5 ? 4 : items.length, rest = items.slice(cut);
  const link = ({ to, label, icon: Icon, count, end }: NavItem) => (
    <NavLink key={to} to={to} end={end} prefetch="intent"><Icon aria-hidden /><span>{label}</span>{!!count && <em aria-label={`${count} new`}>{count}</em>}</NavLink>
  );
  const other = role === "client" ? "trainer" : "client";
  return (
    <div className="shell">
      <div className={`progress${busy ? " on" : ""}`} aria-hidden />
      <aside className="side">
        <Link to="/" className="logo" aria-label="gymapp home"><i aria-hidden />gymapp</Link>
        <nav aria-label="Dashboard">
          {items.slice(0, cut).map(link)}
          {rest.length > 0 && (
            <>
              <button type="button" className={`more${rest.some((r) => pathname.startsWith(r.to)) ? " active" : ""}`} aria-expanded={more} aria-controls="more-links" onClick={() => setMore(!more)} onKeyDown={(e) => e.key === "Escape" && setMore(false)}><Ellipsis aria-hidden /><span>More</span></button>
              <div id="more-links" className={`extras${more ? " open" : ""}`}>{rest.map(link)}</div>
            </>
          )}
        </nav>
        <div className="me">
          <p><b>{who}</b><small>{role === "trainer" ? "Trainer" : "Client"}</small></p>
          {demo ? <Form method="post" action="/demo"><button className="link" name="as" value={other}><Repeat aria-hidden />See the {other}'s side</button></Form>
            : both && <Link className="link" to={role === "trainer" ? "/app" : "/coach"}><Repeat aria-hidden />{role === "trainer" ? "My own training" : "Trainer dashboard"}</Link>}
          <Form method="post" action="/logout"><button className="link"><LogOut aria-hidden />Sign out</button></Form>
        </div>
      </aside>
      <main id="main" className="page">
        {demo && <p className="demo-note" role="note"><b>Demo</b> Everything here is made up and only you can see it. It's deleted after a day.</p>}
        {children}
      </main>
    </div>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return <header className="page-head"><div><h1>{title}</h1>{sub && <p className="dim">{sub}</p>}</div>{children && <div className="acts">{children}</div>}</header>;
}
/** A titled block. Use `aside` for a link or count on the right of the title. */
export function Card({ title, aside, children, className = "" }: { title?: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <section className={`panel card-block ${className}`}>{(title || aside) && <div className="card-head">{title && <h2>{title}</h2>}{aside}</div>}{children}</section>;
}
export function Stat({ label, value, note }: { label: string; value: React.ReactNode; note?: React.ReactNode }) {
  return <div className="stat"><small>{label}</small><b>{value}</b>{note && <span>{note}</span>}</div>;
}
/** What to show when there's nothing yet: say what goes here and offer the next step. */
export function Empty({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return <div className="nothing"><p>{children}</p>{action}</div>;
}
export const Problem = ({ children }: { children?: React.ReactNode }) => (children ? <p className="alert" role="alert">{children}</p> : null);
