import { ArrowUpRight } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import type { Route } from "./+types/home";
import { nextSlots } from "../server/bookings.server";
import { shortSlot } from "../lib/slots";
import { gbp, GOALS, PRICES, TIERS, TRAINERS } from "../lib/trainers";

export const meta: Route.MetaFunction = () => [
  { title: "gymapp | Book a personal trainer" },
  { name: "description", content: "Pick a trainer, pick a time, pay online. Personal training in London from £45 a session." },
];
export async function loader() {
  return { next: await nextSlots(TRAINERS) };
}

export default function Home({ loaderData: { next } }: Route.ComponentProps) {
  const [q, setQ] = useSearchParams();
  const goal = q.get("goal"), tier = q.get("tier");
  const shown = TRAINERS.filter((t) => (!goal || t.goals.includes(goal as never)) && (!tier || t.tier === tier));
  const pick = (k: string, v: string | null) =>
    setQ((p) => { v ? p.set(k, v) : p.delete(k); return p; }, { preventScrollReset: true, replace: true });
  return (
    <>
      <section className="hero">
        <img src="/img/hero.webp" alt="" fetchPriority="high" />
        <div className="wrap">
          <h1>Train with someone who knows how</h1>
          <p>Pick a trainer, pick a time, pay online. One-to-one sessions across London from £45.</p>
          <a className="btn" href="#trainers">Find a trainer</a>
        </div>
      </section>

      <section id="trainers" className="wrap block">
        <div className="head">
          <h2>Trainers</h2>
          <p aria-live="polite">{shown.length} of {TRAINERS.length}</p>
        </div>
        <div className="filters">
          <Chips label="Goal" all="Any goal" items={GOALS} value={goal} onPick={(v) => pick("goal", v)} />
          <Chips label="Level" all="Any level" items={TIERS} value={tier} onPick={(v) => pick("tier", v)} />
        </div>
        {shown.length ? (
          <ul className="grid">
            {shown.map((t) => (
              <li key={t.id}>
                <Link to={`/trainers/${t.id}`} className="card" prefetch="intent">
                  <img src={t.img} alt="" loading="lazy" width={960} height={1200} />
                  <span className="tag">{t.tier}</span>
                  <div>
                    <h3>{t.name}<ArrowUpRight aria-hidden /></h3>
                    <p>{t.focus}, {t.area}</p>
                    <dl>
                      <div><dt>From</dt><dd>{gbp(PRICES[t.tier][1])}</dd></div>
                      <div><dt>Next free</dt><dd>{next[t.id] ? shortSlot(next[t.id]!) : "Fully booked"}</dd></div>
                    </dl>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="none"><p>No trainer matches both filters.</p><button className="btn ghost" onClick={() => setQ({}, { preventScrollReset: true })}>Clear filters</button></div>
        )}
      </section>

      <section id="how" className="wrap block how">
        <h2>Booked in three steps</h2>
        <ol>
          <li><h3>Choose your time</h3><p>You only see slots that are free. We hold yours while you pay.</p></li>
          <li><h3>Confirm your email</h3><p>We email you a six-digit code. There's no password to remember.</p></li>
          <li><h3>Pay and turn up</h3><p>Pay securely with Stripe, then add the session to your calendar.</p></li>
        </ol>
      </section>
    </>
  );
}

function Chips({ label, all, items, value, onPick }: { label: string; all: string; items: string[]; value: string | null; onPick: (v: string | null) => void }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {[null, ...items].map((i) => <button key={i ?? all} aria-pressed={value === i} onClick={() => onPick(i)}>{i ?? all}</button>)}
    </div>
  );
}
