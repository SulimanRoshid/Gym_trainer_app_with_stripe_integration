import type { Route } from "./+types/export";
import { audit, clientContext } from "../../server/access.server";
import { exportData } from "../../server/training.server";
export async function loader({ context }: Route.LoaderArgs) {
  const { user } = context.get(clientContext);
  const body = JSON.stringify(await exportData(user.id), null, 2);
  await audit(user.id, "export").run();
  return new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="gymapp-my-data.json"' } });
}
