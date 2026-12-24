import { env } from "cloudflare:workers";
import { CheckoutElementsProvider, PaymentElement, useCheckoutElements } from "@stripe/react-stripe-js/checkout";
import { loadStripe, type Appearance, type Stripe } from "@stripe/stripe-js";
import { Check, Copy, Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { data, Form, redirect, useActionData, useNavigate, useNavigation, useSubmit } from "react-router";
import type { Route } from "./+types/checkout";
import { bookedTrainer, changeEmail, getBooking, holding, openPayment, release, stripe } from "../server/bookings.server";
import { checkCode, pendingCode, sendCode, signIn, signOut } from "../server/email.server";
import { longDate, time } from "../lib/slots";
import { gbp, packName } from "../lib/trainers";

export const meta: Route.MetaFunction = () => [{ title: "Checkout | gymapp" }];

export async function loader({ params }: Route.LoaderArgs) {
  const b = await getBooking(params.id);
  if (!b) throw data(null, 404);
  if (!holding(b)) throw redirect(`/booking/${b.id}`);
  const base = { id: b.id, t: bookedTrainer(b), slot: b.slot_start, pack: b.pack, amount: b.amount };
  if (!b.stripe_session) return { ...base, ends: b.hold_until, sentTo: (await pendingCode(b.id))?.email ?? null, pay: null };
  const s = await stripe().checkout.sessions.retrieve(b.stripe_session);
  if (s.status !== "open") throw redirect(`/booking/${b.id}`);
  return { ...base, ends: s.expires_at * 1000, sentTo: null, pay: { email: b.email!, secret: s.client_secret!, pk: env.STRIPE_PUBLISHABLE_KEY } };
}

export async function action({ params, request }: Route.ActionArgs) {
  const b = await getBooking(params.id);
  if (!b) throw data(null, 404);
  const form = await request.formData();
  const intent = form.get("intent");
  const here = `/checkout/${b.id}`;
  if (intent === "leave") {
    await release(b);
    return redirect((await getBooking(b.id))!.status === "expired" ? `/trainers/${b.trainer_id}` : `/booking/${b.id}`);
  }
  if (!holding(b)) return redirect(`/booking/${b.id}`);
  if (intent === "change") {
    await changeEmail(b);
    return redirect(here, { headers: { "Set-Cookie": await signOut(request) } });
  }
  if (b.stripe_session) return redirect(here);
  const { success } = await env.EMAIL_LIMIT.limit({ key: request.headers.get("cf-connecting-ip") ?? "local" });
  if (!success) return data({ error: "That's a lot of attempts. Wait a minute, then try again." }, 429);
  if (intent === "send") {
    const r = await sendCode(b.id, form.get("email"));
    return r.ok ? redirect(here) : data({ error: r.error }, 400);
  }
  if (intent === "verify") {
    const r = await checkCode(b.id, form.get("code"));
    if (!r.ok) return data({ error: r.error }, 400);
    const cookie = await signIn(r.email);
    await openPayment(b.id, r.email, new URL(request.url).origin);
    return redirect(here, { headers: { "Set-Cookie": cookie } });
  }
  throw data(null, 400);
}

const appearance: Appearance = {
  theme: "night",
  variables: { colorPrimary: "#ff5a1f", colorBackground: "#1a1d20", colorText: "#f4f5f5", colorTextSecondary: "#a5abb0", colorDanger: "#ff8f8f", borderRadius: "10px", fontFamily: "system-ui, sans-serif", fontSizeBase: "16px" },
};
let loading: Promise<Stripe | null> | undefined;

export default function Checkout({ loaderData: d }: Route.ComponentProps) {
  return (
    <div className="wrap pay">
      <section>
        <EmailStep sentTo={d.sentTo} confirmed={d.pay?.email ?? null} />
        {d.pay && <Payment key={d.pay.secret} id={d.id} amount={d.amount} pay={d.pay} />}
      </section>
      <aside className="panel sum">
        <img src={d.t.img} alt="" width={960} height={1200} />
        <div><h2>{d.t.name}</h2><p>{packName(d.pack)}</p></div>
        <dl>
          <div><dt>{d.pack === 1 ? "When" : "First session"}</dt><dd>{longDate(d.slot)}, {time(d.slot)}</dd></div>
          <div><dt>Where</dt><dd>{d.t.gym}, {d.t.area}</dd></div>
          <div className="total"><dt>Total</dt><dd>{gbp(d.amount)}</dd></div>
        </dl>
        <Hold ends={d.ends} />
        <Form method="post"><button className="link" name="intent" value="leave">Choose a different time</button></Form>
      </aside>
    </div>
  );
}

function EmailStep({ sentTo, confirmed }: { sentTo: string | null; confirmed: string | null }) {
  const error = useActionData<typeof action>()?.error;
  const nav = useNavigation();
  const submit = useSubmit();
  const intent = nav.formData?.get("intent");
  const [edit, setEdit] = useState(false);
  const [code, setCode] = useState("");
  useEffect(() => { setEdit(false); setCode(""); }, [sentTo]);
  useEffect(() => { if (error) setCode(""); }, [error]);
  if (confirmed)
    return (
      <div className="step">
        <h1><i className="ok"><Check aria-hidden /></i>Email confirmed</h1>
        <Form method="post" className="who-pays"><b>{confirmed}</b><button className="link" name="intent" value="change">Use a different email</button></Form>
      </div>
    );
  if (sentTo && !edit)
    return (
      <div className="step">
        <h1><i>1</i>Enter your code</h1>
        <p className="dim">We emailed six digits to <b className="ink">{sentTo}</b>. The code works for 10 minutes. Check your spam folder if you can't see it.</p>
        <Form method="post" className="step">
          <input type="hidden" name="intent" value="verify" />
          <label className="field"><span>Six-digit code</span>
            <input className="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required autoFocus value={code}
              aria-invalid={!!error} aria-describedby={error ? "email-error" : undefined}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                setCode(v);
                if (v.length === 6 && nav.state === "idle") submit({ intent: "verify", code: v }, { method: "post" });
              }} />
          </label>
          {error && <p id="email-error" className="alert" role="alert">{error}</p>}
          <button className="btn wide" disabled={nav.state !== "idle" || code.length !== 6}>{intent === "verify" ? "Checking" : "Confirm email"}</button>
        </Form>
        <Form method="post" className="again">
          <input type="hidden" name="email" value={sentTo} />
          <button className="link" name="intent" value="send" disabled={nav.state !== "idle"}>{intent === "send" ? "Sending" : "Send a new code"}</button>
          <button type="button" className="link" onClick={() => setEdit(true)}>Use a different email</button>
        </Form>
      </div>
    );
  return (
    <Form method="post" className="step">
      <h1><i>1</i>Confirm your email</h1>
      <p className="dim">We'll email you a six-digit code. Payment opens once you've entered it.</p>
      <label className="field"><span>Email</span>
        <input name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={sentTo ?? ""} aria-invalid={!!error} aria-describedby={error ? "email-error" : undefined} />
      </label>
      {error && <p id="email-error" className="alert" role="alert">{error}</p>}
      <button className="btn wide" name="intent" value="send" disabled={nav.state !== "idle"}>{intent === "send" ? "Sending" : "Email me a code"}</button>
    </Form>
  );
}

function Payment({ id, amount, pay }: { id: string; amount: number; pay: { secret: string; pk: string } }) {
  // Stripe.js only runs in the browser, so the form mounts after hydration.
  const [client, setClient] = useState<Promise<Stripe | null> | null>(null);
  useEffect(() => setClient((loading ??= loadStripe(pay.pk))), [pay.pk]);
  if (!client) return <div className="step"><Loading /></div>;
  return (
    <CheckoutElementsProvider stripe={client} options={{ clientSecret: pay.secret, defaultValues: { billingAddress: { address: { country: "GB" } } }, elementsOptions: { appearance, savedPaymentMethod: { enableSave: "never" } } }}>
      <PayForm id={id} amount={amount} />
    </CheckoutElementsProvider>
  );
}

const Loading = () => <div className="skeleton" role="status"><span className="sr">Loading secure checkout</span><i /><i /><i /></div>;

function Hold({ ends }: { ends: number }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, ends - Date.now()));
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, [ends]);
  if (left === 0) return <p className="alert" role="alert">Your hold on this time has ended. Choose a time again.</p>;
  const s = Math.floor((left ?? 0) / 1000);
  return <p className="fine">Your time is held for <b className="mono">{left === null ? "--:--" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`}</b></p>;
}

function PayForm({ id, amount }: { id: string; amount: number }) {
  const state = useCheckoutElements();
  const go = useNavigate();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const loaded = state.type === "success";
  useEffect(() => { if (loaded) title.current?.focus({ preventScroll: true }); }, [loaded]);

  if (state.type === "loading") return <div className="step"><Loading /></div>;
  if (state.type === "error") return <p className="alert" role="alert">Checkout could not load: {state.error.message} Refresh the page to try again.</p>;
  const { checkout } = state;

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await checkout.confirm({ redirect: "if_required" });
    if (r.type === "error") {
      setError(r.error.message);
      setBusy(false);
      return;
    }
    setDone(true);
    setTimeout(() => go(`/booking/${id}`), 700);
  }
  return (
    <form onSubmit={pay} className="step">
      <h2 ref={title} tabIndex={-1}><i>2</i>Pay {gbp(amount)}</h2>
      <TestCard />
      <PaymentElement options={{ layout: "tabs" }} onReady={() => setReady(true)} />
      {error && <p className="alert" role="alert">{error}</p>}
      <button className={`btn wide${done ? " paid" : ""}`} disabled={!ready || busy}>
        {done ? <><Check aria-hidden />Paid</> : busy ? "Paying" : <><Lock aria-hidden />Pay {gbp(amount)}</>}
      </button>
    </form>
  );
}

function TestCard() {
  const [copied, setCopied] = useState(false);
  return (
    <div className="testcard">
      <p><b className="mono">4242 4242 4242 4242</b><small>Use this test card with any future date and any CVC. Never enter a real card.</small></p>
      <button type="button" className="btn ghost" onClick={async () => { await navigator.clipboard.writeText("4242424242424242"); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
        {copied ? <><Check aria-hidden />Copied</> : <><Copy aria-hidden />Copy</>}
      </button>
    </div>
  );
}
