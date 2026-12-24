import { Check, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/log";
import { draftKey, useUnfinished } from "../../components/client/draft";
import { dated, kilos, plural, weekName } from "../../components/client/format";
import { Card, Empty, PageHead } from "../../components/shell";
import { londonDay, weekday, weekStart } from "../../lib/slots";
import { volume } from "../../lib/training";
import { clientContext } from "../../server/access.server";
import { workouts } from "../../server/training.server";

export const meta: Route.MetaFunction = () => [{ title: "Workouts | gymapp" }];

export async function loader({ context, request }: Route.LoaderArgs) {
  const { user } = context.get(clientContext);
  const q = new URL(request.url).searchParams, done = q.get("done");
  const list = (await workouts(user.id)).map((w) => ({
    id: w.id, day: w.day, title: w.title, minutes: w.minutes, volume: Math.round(volume(w)),
    sets: w.entries.reduce((n, e) => n + e.sets.length, 0), what: w.entries.map((e) => e.exercise).join(", "),
  }));
  return { list, today: londonDay(), draft: draftKey(user.id), fresh: done === "saved" ? q.get("id") : null, done: done === "saved" ? "Workout saved." : done === "deleted" ? "Workout deleted." : null };
}
const STEP = 8;

export default function LogPage({ loaderData: d }: Route.ComponentProps) {
  const [shown, setShown] = useState(STEP);
  const unfinished = useUnfinished(d.draft);
  const weeks = new Map<string, typeof d.list>();
  for (const w of d.list) weeks.set(weekStart(w.day), [...(weeks.get(weekStart(w.day)) ?? []), w]);
  return (
    <>
      <PageHead title="Workouts" sub={d.list.length ? `${plural(d.list.length, "workout")} logged` : undefined}>
        <Link className="btn" to={unfinished?.to ?? "/app/log/new"}>{unfinished ? "Continue workout" : "Log workout"}</Link>
      </PageHead>
      {d.done && <p className="c-ok" role="status"><Check aria-hidden />{d.done}</p>}
      {!d.list.length && <Card><Empty>Each workout you log is kept here, and your last sets are ready to repeat next time.</Empty></Card>}
      {[...weeks].slice(0, shown).map(([monday, list]) => {
        const total = list.reduce((n, w) => n + w.volume, 0);
        return (
          <Card key={monday} title={weekName(monday, d.today)} aside={<span className="c-sum">{plural(list.length, "workout")}{total > 0 && `, ${kilos(total)}`}</span>}>
            <ul className="rows c-log">
              {list.map((w) => (
                <li key={w.id} className={w.id === d.fresh ? "fresh" : undefined}>
                  <Link to={`/app/log/${w.id}`}>
                    <span className="c-day"><b>{weekday(w.day)}</b><small>{dated(w.day, d.today)}</small></span>
                    <span className="c-what"><b>{w.title}</b><small>{w.what || "No sets logged"}</small></span>
                    <span className="c-nums">
                      {w.sets > 0 && <span>{plural(w.sets, "set")}</span>}
                      {w.volume > 0 && <span>{kilos(w.volume)}</span>}
                      {w.minutes && <span>{w.minutes} min</span>}
                    </span>
                    <ChevronRight aria-hidden /><span className="sr">Edit</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
      {weeks.size > shown && <button type="button" className="btn ghost c-left" onClick={() => setShown(shown + STEP)}>Show earlier weeks</button>}
    </>
  );
}
