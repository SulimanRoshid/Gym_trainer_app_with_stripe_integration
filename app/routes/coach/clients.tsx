import { MessageSquare, Search } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { Route } from "./+types/clients";
import { plural, Reasons } from "../../components/coach/bits";
import { Empty, PageHead } from "../../components/shell";
import { shortDay, shortSlot } from "../../lib/slots";
import { coachContext } from "../../server/access.server";
import { clients } from "../../server/coaching.server";

export const meta: Route.MetaFunction = () => [{ title: "Clients | gymapp" }];

export async function loader({ context }: Route.LoaderArgs) {
  const all = await clients(context.get(coachContext));
  return { clients: all.map(({ email, name, since: _, ...c }) => ({ ...c, name: name || email })) };
}
const SHOW = { all: "All", attention: "Needs attention", unread: "Unread" };
type Show = keyof typeof SHOW;

export default function Clients({ loaderData: { clients: all } }: Route.ComponentProps) {
  const [params, setParams] = useSearchParams(), [q, setQ] = useState("");
  const asked = params.get("show") ?? "", show: Show = Object.hasOwn(SHOW, asked) ? (asked as Show) : "all";
  const fits = { all: () => true, attention: (c: (typeof all)[number]) => c.attention.length > 0, unread: (c: (typeof all)[number]) => c.unread > 0 };
  const found = all.filter((c) => fits[show](c) && c.name.toLowerCase().includes(q.trim().toLowerCase()));
  if (!all.length) return (
    <div className="coach">
      <PageHead title="Clients" />
      <section className="panel card-block"><Empty action={<Link className="btn small" to="/coach/schedule">Set your hours</Link>}>Nobody has booked you yet. Clients appear here as soon as they pay for a session. Check your hours are right so they can find a time.</Empty></section>
    </div>
  );
  return (
    <div className="coach">
      <PageHead title="Clients" sub={plural(all.length, "client")} />
      <div className="co-find">
        <label className="co-search"><Search aria-hidden /><span className="sr">Search clients by name</span><input type="search" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="chips" role="group" aria-label="Show">
          {(Object.keys(SHOW) as Show[]).map((k) => (
            <button key={k} type="button" aria-pressed={show === k} onClick={() => setParams(k === "all" ? {} : { show: k }, { replace: true, preventScrollReset: true })}>{SHOW[k]} <span className="mono">{all.filter(fits[k]).length}</span></button>
          ))}
        </div>
      </div>
      <p className="sr" role="status">{plural(found.length, "client")} shown</p>
      {found.length ? (
        <ul className="co-roster">
          {found.map((c) => (
            <li key={c.id}>
              <div className="name">
                <Link to={`/coach/clients/${c.id}`}>{c.name}</Link>
                {(c.attention.length > 0 || c.unread > 0) && <div className="co-pills">
                  {c.unread > 0 && <span className="pill co-new"><MessageSquare aria-hidden />{c.unread} unread</span>}
                  <Reasons of={c.attention} />
                </div>}
              </div>
              <dl>
                <div><dt>Next session</dt><dd>{c.next ? shortSlot(c.next) : "None booked"}</dd></div>
                <div><dt>Last session</dt><dd>{c.last ? shortSlot(c.last) : "None yet"}</dd></div>
                <div><dt>Sessions left</dt><dd>{c.left}</dd></div>
                <div><dt>Last workout logged</dt><dd>{!c.share ? "Log not shared" : c.last_workout ? shortDay(c.last_workout) : "None yet"}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <section className="panel card-block"><Empty action={<button type="button" className="btn small ghost" onClick={() => { setQ(""); setParams({}, { replace: true }); }}>Show all clients</button>}>
          {q.trim() ? `No clients match "${q.trim()}"${show === "all" ? "" : ` in ${SHOW[show].toLowerCase()}`}.` : show === "unread" ? "No unread messages." : "Nobody needs attention right now."}
        </Empty></section>
      )}
    </div>
  );
}
