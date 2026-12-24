// Full purchase in a real browser: node tests/pay.e2e.mjs [origin] [email] [session]
// Locally the emailed code is read from the simulator. Elsewhere, pass a session token for a proven email.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mailedCode } from "./mail.mjs";
const origin = process.argv[2] ?? "http://localhost:3000";
const email = process.argv[3] ?? `tester+${Date.now()}@example.com`;
const session = process.argv[4];
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
if (session) await page.context().addCookies([{ name: "session", value: session, url: origin, httpOnly: true, secure: true }]);
const problems = [];
page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text().slice(0, 300)));
page.on("pageerror", (e) => problems.push("pageerror " + e.message));
// Full-page shots resize the window, which disturbs Stripe's frames, so checkout uses the viewport only.
const shot = (n) => page.screenshot({ path: `shots/${n}.png`, fullPage: !page.url().includes("/checkout/") });
try {
  await page.goto(origin, { waitUntil: "networkidle" });
  await shot("home");
  await page.goto(`${origin}/trainers/daniel-okafor`, { waitUntil: "networkidle" });
  await page.locator(".packs label").nth(1).click();
  await page.locator(".days button").last().click();
  await page.locator(".times label").last().click();
  await shot("trainer");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/checkout\//);
  if (session) await page.getByRole("heading", { name: "Email confirmed" }).waitFor();
  else {
    assert.equal(await page.locator("iframe").count(), 0, "nothing from Stripe loads before the email is proven");
    await shot("email");
    await page.getByLabel("Email").fill(email);
    const since = Date.now();
    await page.getByRole("button", { name: "Email me a code" }).click();
    await page.getByLabel("Six-digit code").waitFor();
    const code = await mailedCode(since);
    await page.getByLabel("Six-digit code").pressSequentially(code === "111111" ? "222222" : "111111");
    await page.getByText("That code isn't right. 4 tries left.").waitFor();
    await shot("code");
    await page.getByLabel("Six-digit code").pressSequentially(code, { delay: 60 });
    await page.getByRole("heading", { name: "Email confirmed" }).waitFor({ timeout: 20000 });
  }
  await page.locator('iframe[title="Secure payment input frame"]').first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(5000);
  await shot("payment");
  let card;
  for (const f of page.frames()) if (await f.locator('input[name="number"]').count().catch(() => 0)) card = f;
  assert.ok(card, "card form is shown");
  await card.locator('input[name="number"]').fill("4242424242424242");
  await card.locator('input[name="expiry"]').fill("1234");
  await card.locator('input[name="cvc"]').fill("123");
  const zip = card.locator('input[name="postalCode"]');
  if (await zip.count()) await zip.fill("E1 6AN");
  // Scroll first: an instant scroll-and-click is hit-tested against the old position, inside Stripe's frame.
  const payButton = page.getByRole("button", { name: /^Pay £/ });
  await payButton.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await payButton.click();
  await page.waitForURL(/\/booking\//, { timeout: 45000 });
  await page.getByRole("heading", { name: "You're booked" }).waitFor({ timeout: 20000 });
  await shot("booked");
  assert.ok(await page.getByText(email).isVisible(), "the email reached the booking");
  console.log("PAID", page.url());
  const ics = await (await page.request.get(page.url() + "/calendar.ics")).text();
  assert.match(ics, /BEGIN:VEVENT[\s\S]*DTSTART:\d{8}T\d{6}Z/);
  await page.getByRole("button", { name: "Cancel booking" }).click();
  await page.waitForTimeout(400);
  await shot("cancel");
  await page.getByRole("button", { name: "Cancel and refund" }).click();
  await page.getByRole("heading", { name: "Booking cancelled" }).waitFor({ timeout: 20000 });
  console.log("REFUNDED");
} catch (e) {
  await shot("failure");
  console.log("FAILED at", page.url(), "\n", e.message);
  process.exitCode = 1;
} finally {
  console.log("console problems:", [...new Set(problems)]);
  await browser.close();
}
