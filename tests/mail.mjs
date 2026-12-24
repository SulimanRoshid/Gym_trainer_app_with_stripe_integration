import { readdirSync, readFileSync, statSync } from "node:fs";
const root = new URL("../.wrangler/tmp/email/", import.meta.url).pathname;
/** The code in the newest email saved by the local simulator since a given time. */
export async function mailedCode(since) {
  for (let i = 0; i < 40; i++) {
    const files = readdirSync(root, { recursive: true }).filter((f) => f.endsWith(".txt")).map((f) => [statSync(root + f).mtimeMs, root + f]);
    const [newest] = files.filter(([t]) => t >= since).sort((a, b) => b[0] - a[0]);
    const code = newest && /code is (\d{6})/.exec(readFileSync(newest[1], "utf8"))?.[1];
    if (code) return code;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no email was sent");
}
