import { data, isRouteErrorResponse } from "react-router";

/**
 * Runs a server action so that losing signal gives an error beside the form, not an error page that throws away what was typed.
 * The status matters: after an error the page's data isn't fetched again, which would fail as well.
 */
export async function keep<T extends object>(serverAction: () => Promise<T>) {
  try {
    const r = await serverAction();
    return data<T | { error: string }>(r, "error" in r && r.error ? 400 : 200);
  } catch (e) {
    if (e instanceof Response || isRouteErrorResponse(e)) throw e;
    return data<T | { error: string }>({ error: "That didn't save. Check your signal and try again." }, 503);
  }
}
