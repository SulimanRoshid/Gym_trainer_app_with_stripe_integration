import { Plus } from "lucide-react";
import { useState } from "react";
import type { Route } from "./+types/plans";
import { reply, UNKNOWN } from "../../components/coach/bits";
import { PlanCard, PlanEditor, planView } from "../../components/coach/plans";
import { Empty, PageHead } from "../../components/shell";
import { coachContext } from "../../server/access.server";
import { deletePlan, savePlan, templates } from "../../server/coaching.server";

export const meta: Route.MetaFunction = () => [{ title: "Plans | gymapp" }];

export const loader = async ({ context }: Route.LoaderArgs) => ({ plans: (await templates(context.get(coachContext))).map(planView) });

export async function action({ context, request }: Route.ActionArgs) {
  const coach = context.get(coachContext), form = await request.formData(), id = String(form.get("plan") ?? "");
  switch (form.get("intent")) {
    case "save": return reply(await savePlan(coach, form, undefined, id || undefined));
    case "delete": await deletePlan(coach, id); return reply(null);
    default: return reply(UNKNOWN);
  }
}

export default function Plans({ loaderData: { plans } }: Route.ComponentProps) {
  const [adding, setAdding] = useState(false);
  const start = <button type="button" className="btn small" onClick={() => setAdding(true)}><Plus aria-hidden />New template</button>;
  return (
    <div className="coach">
      <PageHead title="Plans" sub="Workouts you can reuse. Set one for a client from the Plan tab on their page.">{!adding && plans.length > 0 && start}</PageHead>
      {adding && <PlanEditor heading="New template" onClose={() => setAdding(false)} />}
      {plans.length ? (
        <div className="two">{plans.map((p) => <PlanCard key={p.id} plan={p} about="It goes from your templates. Clients who already have it keep their copy." />)}</div>
      ) : !adding && (
        <section className="panel card-block"><Empty action={start}>Write a workout once, then set it for any client in a couple of taps. Each client gets their own copy, so you can change the weights for them without touching the original.</Empty></section>
      )}
    </div>
  );
}
