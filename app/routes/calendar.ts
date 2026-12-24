import type { Route } from "./+types/calendar";
import { bookedTrainer, getBooking, mayOpen } from "../server/bookings.server";
import { currentUser } from "../server/session.server";
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
export async function loader({ params, request }: Route.LoaderArgs) {
  const b = await getBooking(params.id);
  if (b?.status !== "paid" || !mayOpen(b, await currentUser(request))) throw new Response(null, { status: 404 });
  const t = bookedTrainer(b), start = Date.parse(b.slot_start);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//gymapp//EN", "BEGIN:VEVENT", `UID:${b.id}@gymapp`, `DTSTAMP:${stamp(b.paid_at!)}`,
    `DTSTART:${stamp(start)}`, `DTEND:${stamp(start + 3600_000)}`, `SUMMARY:Training with ${t.name}`, `LOCATION:${t.gym}\\, ${t.area}`, "END:VEVENT", "END:VCALENDAR", ""];
  return new Response(lines.join("\r\n"), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="training.ics"' } });
}
