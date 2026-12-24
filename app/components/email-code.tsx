import { useEffect, useState } from "react";
import { Form, useNavigation, useSubmit } from "react-router";

/** The two steps that prove an email: ask for it, then take the code. The page's action handles "send" and "verify". */
export function EmailCode({ sentTo, error, step, title, intro, next }: { sentTo: string | null; error?: string | null; step?: number; title: string; intro: string; next?: string }) {
  const nav = useNavigation();
  const submit = useSubmit();
  const intent = nav.formData?.get("intent");
  const [edit, setEdit] = useState(false);
  const [code, setCode] = useState("");
  useEffect(() => { setEdit(false); setCode(""); }, [sentTo]);
  useEffect(() => { if (error) setCode(""); }, [error]);
  const badge = step ? <i>{step}</i> : null;
  const hidden = next ? <input type="hidden" name="next" value={next} /> : null;
  const problem = error ? <p id="email-error" className="alert" role="alert">{error}</p> : null;
  if (sentTo && !edit)
    return (
      <div className="step">
        <h1>{badge}Enter your code</h1>
        <p className="dim">We emailed six digits to <b className="ink">{sentTo}</b>. The code works for 10 minutes. Check your spam folder if you can't see it.</p>
        <Form method="post" className="step">
          <input type="hidden" name="intent" value="verify" />{hidden}
          <label className="field"><span>Six-digit code</span>
            <input className="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required autoFocus value={code}
              aria-invalid={!!error} aria-describedby={error ? "email-error" : undefined}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                setCode(v);
                if (v.length === 6 && nav.state === "idle") submit({ intent: "verify", code: v, ...(next ? { next } : {}) }, { method: "post" });
              }} />
          </label>
          {problem}
          <button className="btn wide" disabled={nav.state !== "idle" || code.length !== 6}>{intent === "verify" ? "Checking" : "Confirm email"}</button>
        </Form>
        <Form method="post" className="again">
          <input type="hidden" name="email" value={sentTo} />{hidden}
          <button className="link" name="intent" value="send" disabled={nav.state !== "idle"}>{intent === "send" ? "Sending" : "Send a new code"}</button>
          <button type="button" className="link" onClick={() => setEdit(true)}>Use a different email</button>
        </Form>
      </div>
    );
  return (
    <Form method="post" className="step">
      <h1>{badge}{title}</h1>
      <p className="dim">{intro}</p>
      {hidden}
      <label className="field"><span>Email</span>
        <input name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={sentTo ?? ""} aria-invalid={!!error} aria-describedby={error ? "email-error" : undefined} />
      </label>
      {problem}
      <button className="btn wide" name="intent" value="send" disabled={nav.state !== "idle"}>{intent === "send" ? "Sending" : "Email me a code"}</button>
    </Form>
  );
}
