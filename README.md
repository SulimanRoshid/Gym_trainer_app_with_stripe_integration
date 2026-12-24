# gymapp

Book and pay for a personal trainer, then train: clients log workouts and see trends, trainers run their day and their clients. A demo: the trainers are fictional and Stripe runs in test mode only (the server refuses live keys).

Cloudflare Worker, D1, React Router, Stripe Checkout Sessions with Elements.

- `npm run dev` runs on http://localhost:3000 with secrets from Infisical (Stripe project, `dev`). Run `npm run migrate` once first.
- For local webhooks: `stripe listen --latest --events checkout.session.completed,checkout.session.async_payment_succeeded --forward-to localhost:3000/api/stripe/webhook`
- `npm run deploy` builds, migrates and deploys. The live Worker's Stripe secrets are copies of Infisical's `staging` values, and are not updated by a deploy.
- `npm test` checks slots, prices and training calculations. `node tests/access.e2e.mjs` attacks the permissions. `node tests/flow.e2e.mjs` and `node tests/pay.e2e.mjs [origin] [email] [session]` use the real sandbox.

## Signing in and permissions

- **Signing in** (`app/server/session.server.ts`): an emailed six-digit code, no passwords. A login code only works in the browser that asked for it. Sessions are random tokens stored as keyed hashes, 30 days for clients and 7 for trainers, and can be ended from the account page.
- **Permissions** (`app/server/access.server.ts`): the `/app` and `/coach` layouts guard every page below them in middleware. Trainers reach clients only through `clientOf`, and training logs only while the client is sharing. Someone else's record is a 404.
- **Owner**: the account in `OWNER_EMAIL` (Infisical and a Worker secret) grants trainer access at `/admin`.
- **Demo**: `/login` offers a private sample workspace that needs no email and is deleted after a day. At most 60 a day.

What each role can see is set out in `docs/features.md`.

## How a booking works

A purchase is a `bookings` row, and each session it pays for is an `appointments` row.

1. Choosing a time holds it. A unique index allows one session per trainer and time.
2. Cloudflare Email Sending mails a six-digit code from login@gymapp.space. The Stripe session is only created once it is entered (`openPayment`), so an unproven email can't pay. The browser then stays signed in for 30 days.
3. The webhook and the booking page both call `fulfil`, which is safe to run twice.
4. Packs last 90 days. Clients book, move and cancel sessions from their dashboard up to 24 hours ahead. The number left is checked inside the insert, so it can't be overspent.
5. A purchase can be refunded in full until a session has taken place or is under 24 hours away.

A job every 15 minutes (`app/server/cron.server.ts`) sends due reminders, frees old holds and deletes finished demos. Run it locally with `curl "localhost:3000/cdn-cgi/handler/scheduled"`.

Codes last 10 minutes, allow five tries and are stored as a keyed hash (`CODE_SECRET`). On the Workers Free plan Cloudflare only delivers to verified destination addresses; Workers Paid delivers to anyone. Locally, emails are saved under `.wrangler/tmp/email`.
Prices are in `app/lib/trainers.ts`. Photo credits are in `public/img/CREDITS.md`.
