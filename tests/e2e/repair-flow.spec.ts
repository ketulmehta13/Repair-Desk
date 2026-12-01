import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { OUTBOX_FILE } from "./e2e-env";

// Demo accounts created by prisma/seed.ts.
const ADMIN = { email: "admin@repairdesk.test", password: "Admin@123" };
const ARJUN = { email: "arjun@repairdesk.test", password: "Tech@123" };
const PRIYA = { email: "priya@repairdesk.test", password: "Tech@123" };

const PHOTO = path.join(__dirname, "fixtures", "after-repair.png");
// Unique per run so OTP rate limits and customer matching never collide between runs.
const CUSTOMER_PHONE = `9${String(Date.now()).slice(-9)}`;

async function signIn(browser: Browser, who: { email: string; password: string }): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(who.email);
  await page.getByLabel("Password").fill(who.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(admin|tech)(\/|$)/);
  return page;
}

/** Opens a status-change dialog and submits it (trigger and submit share a label). */
async function runAction(page: Page, label: string, fill?: (dialog: ReturnType<Page["getByRole"]>) => Promise<void>) {
  await page.getByRole("button", { name: label, exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  if (fill) await fill(dialog);
  await dialog.getByRole("button", { name: label, exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** Reads the newest OTP the mock WhatsApp adapter "sent" to this phone. */
async function latestOtp(phone: string): Promise<string> {
  let code: string | undefined;
  await expect
    .poll(
      () => {
        if (!existsSync(OUTBOX_FILE)) return undefined;
        const messages = readFileSync(OUTBOX_FILE, "utf8")
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((l) => JSON.parse(l) as { to: string; body: string })
          .filter((m) => m.to === phone && /verification code/.test(m.body));
        code = messages.at(-1)?.body.match(/\b(\d{6})\b/)?.[1];
        return code;
      },
      { timeout: 15_000 },
    )
    .toBeTruthy();
  return code!;
}

test("a repair goes from drop-off to delivery across admin, technician and customer", async ({ browser }) => {
  // 1. Admin creates the job card and assigns Arjun.
  const admin = await signIn(browser, ADMIN);
  await admin.goto("/admin/jobs/new");
  await admin.getByLabel("Mobile number").fill(CUSTOMER_PHONE);
  // By id: required labels read "Name *", and a loose "Name" match would be ambiguous.
  await admin.locator("#customerName").fill("E2E Customer");
  await admin.getByLabel("Device type").selectOption("PHONE");
  await admin.getByLabel("Brand").fill("OnePlus");
  await admin.getByLabel("Model").fill("12R");
  await admin.getByLabel("Problem").fill("Screen flickers after a fall");
  await admin.getByLabel("Assign technician").selectOption({ label: "Arjun Mehta" });
  await admin.getByRole("button", { name: "Create job card" }).click();

  await admin.waitForURL(/\/admin\/jobs\/[a-z0-9]+\?created=1/);
  const jobId = new URL(admin.url()).pathname.split("/").pop()!;
  await expect(admin.getByRole("status")).toContainText("created");
  const trackingUrl = await admin.getByRole("link", { name: "Open" }).getAttribute("href");
  expect(trackingUrl).toMatch(/\/track\/[A-Za-z0-9_-]{32}$/);

  // 2. Technician diagnoses and sends the quote.
  const tech = await signIn(browser, ARJUN);
  await tech.goto(`/tech/jobs/${jobId}`);
  await runAction(tech, "Mark diagnosed", async (d) => {
    await d.getByLabel("Diagnosis").fill("Display flex cable damaged; replace display assembly.");
  });
  await runAction(tech, "Send quote", async (d) => {
    await d.getByLabel("Quote amount (₹)").fill("1999");
  });
  await expect(tech.getByText("No actions available for you at this stage.")).toBeVisible();

  // Another technician can't even see the job.
  const priya = await signIn(browser, PRIYA);
  const res = await priya.goto(`/tech/jobs/${jobId}`);
  expect(res?.status()).toBe(404);
  await expect(priya.getByText("Page not found")).toBeVisible();

  // 3. Customer verifies with the WhatsApp OTP and approves the quote.
  const customer = await (await browser.newContext()).newPage();
  await customer.goto(trackingUrl!);
  await expect(customer.getByText("Your quote")).toBeVisible();
  await expect(customer.getByText("₹1,999")).toBeVisible();
  await customer.getByRole("button", { name: "Send code on WhatsApp" }).click();
  await customer.getByLabel("6-digit code").fill(await latestOtp(CUSTOMER_PHONE));
  await customer.getByRole("button", { name: "Verify" }).click();
  await customer.getByRole("button", { name: "Approve quote" }).click();
  await expect(customer.getByText("You approved the quote")).toBeVisible();

  // 4. Technician repairs, adds the after photo, marks it ready.
  await tech.reload();
  await runAction(tech, "Start repair");
  await tech.locator(`#photo-${jobId}`).setInputFiles(PHOTO);
  await expect(tech.getByText("After-repair photo added.")).toBeVisible();
  await expect(tech.getByRole("button", { name: "Mark ready" })).toBeEnabled();
  await runAction(tech, "Mark ready");

  // 5. Customer pays through the (mock) Razorpay checkout → signed webhook → PAID.
  await customer.reload();
  await customer.getByRole("button", { name: /Pay ₹1,999 now/ }).click();
  await customer.waitForURL(/\/pay\/mock\/plink_mock_/);
  await customer.getByRole("button", { name: /Pay ₹1,999 \(test\)/ }).click();
  await customer.waitForURL(/\/track\/[A-Za-z0-9_-]{32}\?paid=1/);
  await expect(customer.getByText("Payment received. Thank you!")).toBeVisible();
  await customer.getByRole("link", { name: "Invoice" }).click();
  await expect(customer.getByText("Total paid")).toBeVisible();

  // 6. Admin hands the device over.
  await admin.goto(`/admin/jobs/${jobId}`);
  await runAction(admin, "Mark delivered");
  await expect(admin.getByText("This job is closed.")).toBeVisible();
  await expect(admin.getByText("Payment received", { exact: false }).or(admin.getByText("Paid", { exact: true })).first()).toBeVisible();
});

test("server-side guards hold for direct requests", async ({ request }) => {
  // Webhooks with a bad signature are rejected.
  const webhook = await request.post("/api/webhooks/razorpay", {
    data: JSON.stringify({ event: "payment_link.paid", payload: {} }),
    headers: { "content-type": "application/json", "x-razorpay-signature": "0".repeat(64) },
  });
  expect(webhook.status()).toBe(401);

  // Cron endpoints need the secret.
  expect((await request.get("/api/cron/cleanup-otp")).status()).toBe(401);
  const cron = await request.get("/api/cron/cleanup-otp", { headers: { authorization: "Bearer e2e-cron-secret" } });
  expect(cron.status()).toBe(200);

  // Admin APIs refuse anonymous callers; admin pages redirect to login.
  expect((await request.get("/api/jobs/export")).status()).toBe(401);
  const page = await request.get("/admin", { maxRedirects: 0 });
  expect(page.status()).toBe(307);
  expect(page.headers()["location"]).toContain("/login");
});
