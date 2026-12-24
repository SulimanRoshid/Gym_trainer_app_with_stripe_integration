import { Check } from "lucide-react";
import { useFetcher } from "react-router";

type Item = { id: string; title: string; at: string; done: boolean };
/** Today's reminders. Ticking shows at once and is undone if it doesn't save. */
export const Todo = ({ list }: { list: Item[] }) => <ul className="rows c-todo">{list.map((r) => <Row key={r.id} r={r} />)}</ul>;

function Row({ r }: { r: Item }) {
  const f = useFetcher(), done = f.state === "idle" ? r.done : !r.done;
  return (
    <li className={done ? "done" : undefined}>
      <f.Form method="post" action="/app/reminders">
        <input type="hidden" name="intent" value="tick" /><input type="hidden" name="id" value={r.id} />
        <button className={`c-tick${done ? " on" : ""}`} aria-pressed={done} aria-label={`${r.title}, done`}><Check aria-hidden /></button>
      </f.Form>
      <div className="c-what"><b>{r.title}</b><small>{r.at}</small></div>
    </li>
  );
}
