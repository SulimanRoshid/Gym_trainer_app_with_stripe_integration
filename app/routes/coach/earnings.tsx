import type { Route } from "./+types/earnings";
import { dated, plural } from "../../components/coach/bits";
import { Bars } from "../../components/charts";
import { Card, Empty, PageHead, Stat } from "../../components/shell";
import { londonDay, month } from "../../lib/slots";
import { gbp, packName, type Pack } from "../../lib/trainers";
import { coachContext } from "../../server/access.server";
import { sales } from "../../server/coaching.server";

export const meta: Route.MetaFunction = () => [{ title: "Earnings | gymapp" }];

export async function loader({ context }: Route.LoaderArgs) {
  const { sales: all, months } = await sales(context.get(coachContext));
  return { months, sales: all.map((s) => ({ id: s.id, client: s.client, pack: packName(s.pack as Pack), day: londonDay(s.paid_at), amount: s.amount, status: s.status })) };
}

export default function Earnings({ loaderData: { months, sales: all } }: Route.ComponentProps) {
  const count = (m: string) => plural(all.filter((s) => s.status === "paid" && s.day.startsWith(m)).length, "sale");
  const name = (m: string) => month(`${m}-15T12:00:00Z`), [last, now] = months.slice(-2) as [(typeof months)[number], (typeof months)[number]];
  return (
    <div className="coach">
      <PageHead title="Earnings" sub="Payments run in test mode, so none of this is real money." />
      <div className="stats">
        <Stat label="This month" value={gbp(now.total)} note={count(now.month)} />
        <Stat label="Last month" value={gbp(last.total)} note={count(last.month)} />
        <Stat label="Last six months" value={gbp(months.reduce((n, m) => n + m.total, 0))} note="Refunds not counted" />
      </div>
      {all.length ? <>
        <Card title="Sales by month">
          <Bars label="Sales" format={gbp} data={months.map((m) => ({ label: name(m.month), name: `${name(m.month)} ${m.month.slice(0, 4)}`, value: m.total }))} />
        </Card>
        <Card title="Sales" aside={<span>Last six months</span>}>
          <ul className="rows co-sales">
            {all.map((s) => (
              <li key={s.id} className={s.status === "paid" ? undefined : "void"}>
                <div><b>{s.client}</b><small>{s.pack}, {dated(s.day)}</small></div>
                <p>{s.status !== "paid" && <span className="pill">{s.status === "refunding" ? "Refund in progress" : "Refunded"}</span>}<span className="mono">{gbp(s.amount)}</span></p>
              </li>
            ))}
          </ul>
        </Card>
      </> : <Card title="Sales"><Empty>No sales in the last six months. Each pack or single session a client buys will be listed here.</Empty></Card>}
    </div>
  );
}
