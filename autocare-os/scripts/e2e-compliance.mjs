// End-to-end checks for go-live features: legal pages, sign-up consent, real e-mail delivery (SMTP),
// Stripe Checkout / customer portal calls (against stripe-mock), GDPR data export and account deletion.
// Needs the app running with EMAIL_PROVIDER=smtp (Mailpit) and STRIPE_API_BASE=http://localhost:12111 (stripe-mock).
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const APP = process.env.APP_URL ?? "http://localhost:3000";
const MAIL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const DB = process.env.DB_CONTAINER ?? "supabase_db_autocare-os";
const CRON_SECRET = process.env.CRON_SECRET ?? "local-cron-secret";
const SHOTS = process.env.SHOTS_DIR ?? join(tmpdir(), "autocare-e2e");
mkdirSync(SHOTS, { recursive: true });
const run = Date.now().toString(36);
const PASSWORD = "correct-horse-battery";

let passed = 0;
const ok = (cond, msg) => { if (!cond) throw new Error(`FAILED: ${msg}`); passed++; console.log(`ok  ${msg}`); };
async function visible(locator, msg, timeout = 10000) {
  try { await locator.filter({ visible: true }).first().waitFor({ state: "visible", timeout }); } catch { throw new Error(`FAILED: ${msg}`); }
  ok(true, msg);
}
const sql = (q) => execSync(`docker exec -i ${DB} psql -U postgres -tA -v ON_ERROR_STOP=1`, { input: q }).toString().trim();

async function mail(to, match, tries = 40) {
  for (let i = 0; i < tries; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
    for (const m of list.messages ?? []) {
      const full = await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json();
      if (match.test(full.Text ?? "") || match.test(full.Subject ?? "")) return full;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

async function signup(page, { name, email, org }) {
  await page.goto(`${APP}/signup`);
  await page.getByLabel(/Entreprise/).check();
  await page.locator("#organization_name").fill(org);
  await page.locator("#email").fill(email);
  await page.locator("#full_name").fill(name);
  await page.locator("#password").fill(PASSWORD);
  await page.locator('input[name="accept_terms"]').check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("heading", { name: "Vérifiez votre boîte mail" }).waitFor();
  const m = await mail(email, /auth\/v1\/verify/);
  await page.goto(m.Text.match(/https?:\/\/\S+\/auth\/v1\/verify\S+/)[0]);
  await page.waitForURL(/\/dashboard$/);
}

const browser = await chromium.launch();
// The welcome tour is covered by one dedicated check; every other context starts with it already seen.
const rawNewContext = browser.newContext.bind(browser);
browser.newContext = async (opts) => { const c = await rawNewContext(opts); await c.addInitScript(() => { try { localStorage.setItem("ac_tour_done", "1"); } catch {} }); return c; };
browser.newPage = async (opts) => (await browser.newContext(opts)).newPage();

const errors = [];
try {
  // ------------------------------------------------------------- legal pages
  const anon = await browser.newPage();
  anon.on("pageerror", (e) => errors.push(e.message));
  for (const [path, title] of [["notice", "Mentions légales"], ["privacy", "Politique de confidentialité"], ["terms", "Conditions générales d'utilisation et de vente"]]) {
    await anon.goto(`${APP}/legal/${path}`);
    await visible(anon.getByRole("heading", { name: title, level: 1 }), `legal page /legal/${path} renders`);
  }
  await visible(anon.getByText("Modèle de document"), "legal pages flag missing company details instead of inventing them");
  await anon.goto(APP);
  await visible(anon.locator("footer").getByRole("link", { name: "Confidentialité" }), "landing footer links to the legal pages");

  // ------------------------------------------------------------- consent is mandatory
  await anon.goto(`${APP}/signup`);
  await anon.locator("#organization_name").fill("Sans consentement");
  await anon.locator("#email").fill(`noconsent.${run}@example.com`);
  await anon.locator("#full_name").fill("No Consent");
  await anon.locator("#password").fill(PASSWORD);
  await anon.locator('input[name="accept_terms"]').evaluate((el) => el.removeAttribute("required"));
  await anon.getByRole("button", { name: "Créer mon compte" }).click();
  await visible(anon.getByText("Vous devez accepter les conditions").first(), "server refuses a sign-up without consent");
  ok(sql(`select count(*) from auth.users where email = 'noconsent.${run}@example.com'`) === "0", "no account created without consent");

  // ------------------------------------------------------------- owner signs up; consent timestamp stored
  const owner = { name: "Olga Owner", email: `olga.${run}@example.com`, org: `Flotte Olga ${run}` };
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await signup(page, owner);
  ok(sql(`select terms_accepted_at is not null from public.profiles p join auth.users u on u.id = p.id where u.email = '${owner.email}'`) === "t", "acceptance of the terms is recorded with its date");
  const orgId = sql(`select organization_id from public.organization_members m join auth.users u on u.id = m.user_id where u.email = '${owner.email}'`);

  // ------------------------------------------------------------- invitation e-mail really sent (SMTP)
  const guest = `guest.${run}@example.com`;
  await page.goto(`${APP}/team`);
  await page.locator("#invite-email").fill(guest);
  await page.getByRole("button", { name: "Envoyer l'invitation" }).click();
  await visible(page.getByText(`Invitation envoyée par e-mail à ${guest}`), "invitation sent by e-mail (SMTP provider)");
  const invite = await mail(guest, /\/invite\//);
  ok(!!invite && /http:\/\/localhost:3000\/invite\/[\w-]{20,}/.test(invite.Text), "invitation e-mail delivered with the invitation link");

  // ------------------------------------------------------------- notification e-mail from the daily job
  await page.goto(`${APP}/vehicles/new`);
  await page.locator("#plate").fill("NOTIF-1");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.waitForURL(/saved=created/);
  const vehicleId = page.url().split("?")[0].split("/").pop();
  sql(`insert into public.maintenance_records (organization_id, vehicle_id, kind, performed_at, next_due_date) values ('${orgId}', '${vehicleId}', 'technical_inspection', current_date - 700, current_date + 5);`);
  const cron = await (await fetch(`${APP}/api/cron/notifications`, { headers: { Authorization: `Bearer ${CRON_SECRET}` } })).json();
  ok(cron.emailed >= 1, `daily job e-mailed the managers (${cron.emailed})`);
  const notifMail = await mail(owner.email, /Contrôle technique à prévoir/);
  ok(!!notifMail && notifMail.Text.includes("NOTIF-1"), "notification e-mail lists the inspection due for NOTIF-1");

  // ------------------------------------------------------------- Stripe Checkout & portal (stripe-mock)
  const stripeHosts = [];
  await page.route(/https:\/\/(checkout|billing)\.stripe\.com\/.*/, (route) => { stripeHosts.push(new URL(route.request().url()).hostname); return route.fulfill({ status: 200, contentType: "text/html", body: "<h1>Stripe</h1>" }); });
  await page.goto(`${APP}/billing`);
  ok((await page.getByText("Le paiement en ligne n'est pas encore configuré").count()) === 0, "billing page sees Stripe as configured");
  await page.getByRole("button", { name: "S'abonner" }).nth(1).click();
  await page.waitForURL(/checkout\.stripe\.com/);
  ok(stripeHosts.includes("checkout.stripe.com"), "subscribing opens a Stripe Checkout session (tax, address and VAT number collection accepted by the Stripe API)");
  ok(sql(`select stripe_customer_id like 'cus_%' from public.subscriptions where organization_id = '${orgId}'`) === "t", "Stripe customer recorded for the organization");
  await page.goto(`${APP}/billing`);
  await page.getByRole("button", { name: "Gérer l'abonnement" }).click();
  await page.waitForURL((u) => /stripe\.(com|me)$/.test(u.hostname), { waitUntil: "commit" });
  ok(true, "customer portal session opened (invoices, payment method, cancellation)");
  await page.unroute(/https:\/\/(checkout|billing)\.stripe\.com\/.*/);

  // ------------------------------------------------------------- GDPR export
  await page.goto(`${APP}/settings`);
  const exp = await page.request.get(`${APP}/api/me/export`);
  const data = await exp.json();
  ok(exp.status() === 200 && data.account.email === owner.email, "personal data export downloads");
  ok(data.organizations[0].vehicles.some((v) => v.plate === "NOTIF-1"), "export includes the managed organization's vehicles");
  const anonExport = await (await browser.newContext()).request.get(`${APP}/api/me/export`, { maxRedirects: 0 });
  ok(anonExport.status() === 307, "export requires a session");

  // ------------------------------------------------------------- account deletion
  const otherId = sql(`select id from auth.users where email <> '${owner.email}' order by created_at desc limit 1`);
  sql(`insert into public.organization_members (organization_id, user_id, role) values ('${orgId}', '${otherId}', 'viewer');`);
  await page.goto(`${APP}/settings`);
  await page.getByRole("button", { name: "Supprimer mon compte" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("SUPPRIMER");
  await page.getByRole("dialog").getByRole("button", { name: "Confirmer" }).click();
  await visible(page.getByText(`Vous êtes le seul propriétaire de « ${owner.org} »`), "deletion blocked while other members depend on the user's organization");
  sql(`delete from public.organization_members where organization_id = '${orgId}' and user_id = '${otherId}';`);
  await page.getByRole("dialog").getByRole("button", { name: "Annuler" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Supprimer mon compte" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("SUPPRIMER");
  await page.getByRole("dialog").getByRole("button", { name: "Confirmer" }).click();
  await page.waitForURL(/\/login\?deleted=1/);
  await visible(page.getByText("Votre compte a été supprimé."), "account deleted and user signed out");
  ok(sql(`select count(*) from auth.users where email = '${owner.email}'`) === "0", "user removed from authentication");
  ok(sql(`select count(*) from public.organizations where id = '${orgId}'`) === "0", "organization where the user was alone is deleted");
  ok(sql(`select count(*) from public.vehicles where organization_id = '${orgId}'`) === "0", "its vehicles are deleted too");
  await page.goto(`${APP}/dashboard`);
  ok(page.url().includes("/login"), "deleted user can no longer access the app");

  ok(errors.length === 0, `no JavaScript errors${errors.length ? `:\n${errors.join("\n")}` : ""}`);
  console.log(`\nALL COMPLIANCE E2E CHECKS PASSED (${passed})`);
} catch (e) {
  for (const [i, c] of browser.contexts().entries()) for (const [j, p] of c.pages().entries()) {
    await p.screenshot({ path: join(SHOTS, `cfail-${i}-${j}.png`), fullPage: true }).catch(() => {});
    console.error(`page ${i}-${j}: ${p.url()}`);
  }
  console.error(errors.join("\n"));
  throw e;
} finally {
  await browser.close();
}
