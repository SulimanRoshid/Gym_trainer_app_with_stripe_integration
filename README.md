# gymapp

Book and pay for a personal trainer. A demo: the trainers are fictional and Stripe runs in test mode only (the server refuses live keys).

Cloudflare Worker, D1, React Router, Stripe Checkout Sessions with Elements.

- `npm run dev` runs on http://localhost:3000 with secrets from Infisical (Stripe project, `dev`). Run `npm run migrate` once first.
- For local webhooks: `stripe listen --latest --events checkout.session.completed,checkout.session.async_payment_succeeded --forward-to localhost:3000/api/stripe/webhook`
- `npm run deploy` builds, migrates and deploys. The live Worker's Stripe secrets are copies of Infisical's `staging` values, and are not updated by a deploy.
- `npm test` checks slots and prices. `node tests/flow.e2e.mjs` and `node tests/pay.e2e.mjs [origin] [email] [session]` use the real sandbox.

## How a booking works

1. Choosing a time inserts a `held` row. A unique index allows one live booking per trainer and time.
2. Cloudflare Email Sending mails a six-digit code from login@gymapp.space. The Stripe session is only created once it is entered (`openPayment`), so an unproven email can't pay. The browser then stays signed in for 30 days.
3. The webhook and the booking page both call `fulfil`, which is safe to run twice.
4. Cancelling 24 hours or more ahead refunds in full and reopens the time.

Codes last 10 minutes, allow five tries and are stored as a keyed hash (`CODE_SECRET`). On the Workers Free plan Cloudflare only delivers to verified destination addresses; Workers Paid delivers to anyone. Locally, emails are saved under `.wrangler/tmp/email`.
Prices are in `app/lib/trainers.ts`. Photo credits are in `public/img/CREDITS.md`.
