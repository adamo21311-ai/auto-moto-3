// End-to-end checks for the final specification: driver accounts and driver space, notification preferences,
// support (public contact + in-app) and admin replies, activity journal, Excel/PDF exports, cost per km,
// AI questions and monthly report, yearly billing and failed payments, platform admin and suspension,
// on desktop, iPhone and Android emulation.
// Needs: local Supabase (Mailpit), stripe-mock and the app started with .env.local (demo providers allowed).
import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const Stripe = require("stripe");

const APP = process.env.APP_URL ?? "http://localhost:3000";
const MAIL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const SHOTS = process.env.SHOTS_DIR ?? join(tmpdir(), "autocare-e2e");
const DB = process.env.DB_CONTAINER ?? "supabase_db_autocare-os";
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_local_test";
mkdirSync(SHOTS, { recursive: true });

const run = Date.now().toString(36);
const PASSWORD = "correct-horse-battery";
const manager = { name: "Maya Gestion", email: `maya.${run}@example.com`, org: `Flotte Maya ${run}` };
const driverUser = { name: "Lina Conduite", email: `lina.${run}@example.com` };
const visitor = { email: `visiteur.${run}@example.com` };
const days = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

let passed = 0;
const ok = (cond, msg) => { if (!cond) throw new Error(`FAILED: ${msg}`); passed++; console.log(`ok  ${msg}`); };
async function visible(locator, msg, timeout = 10000) {
  try { await locator.filter({ visible: true }).first().waitFor({ state: "visible", timeout }); } catch { throw new Error(`FAILED: ${msg}`); }
  ok(true, msg);
}
const sql = (q) => execSync(`docker exec -i ${DB} psql -U postgres -tA -v ON_ERROR_STOP=1`, { input: q }).toString().trim();

async function mailTo(email, pattern) {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    for (const m of list.messages ?? []) {
      const full = await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json();
      const text = `${full.Subject ?? ""}\n${full.Text ?? ""}`;
      const found = text.match(pattern);
      if (found) return found[0].replace(/&amp;/g, "&");
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}
const confirmationLink = async (email) => {
  const link = await mailTo(email, /https?:\/\/\S+\/auth\/v1\/verify\S+/);
  if (!link) throw new Error(`no confirmation e-mail for ${email}`);
  return link;
};

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const browser = await chromium.launch();
const rawNewContext = browser.newContext.bind(browser);
browser.newContext = async (opts) => { const c = await rawNewContext(opts); await c.addInitScript(() => { try { localStorage.setItem("ac_tour_done", "1"); } catch {} }); return c; };

const errors = [];
const watch = (page, who) => {
  page.on("pageerror", (e) => errors.push(`[${who}] ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("404")) errors.push(`[${who}] ${m.text()}`); });
  return page;
};
const noHorizontalScroll = async (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

try {
  // ------------------------------------------------------------- manager account (desktop) + fleet data
  const mCtx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = watch(await mCtx.newPage(), "manager");
  await page.goto(`${APP}/signup`);
  await page.getByLabel(/Entreprise/).check();
  await page.locator("#organization_name").fill(manager.org);
  await page.locator("#email").fill(manager.email);
  await page.locator("#full_name").fill(manager.name);
  await page.locator("#password").fill(PASSWORD);
  await page.locator('input[name="accept_terms"]').check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("heading", { name: "Vérifiez votre boîte mail" }).waitFor();
  await page.goto(await confirmationLink(manager.email));
  await page.waitForURL(/\/dashboard$/);
  const orgId = sql(`select organization_id from public.organization_members m join auth.users u on u.id = m.user_id where u.email = '${manager.email}'`);
  ok(/^[0-9a-f-]{36}$/.test(orgId), "manager account and company created");

  // Business plan (exports, AI analysis) through a signed Stripe webhook, as in production.
  const stripe = new Stripe("sk_test_local_placeholder");
  const send = async (evt) => {
    const payload = JSON.stringify({ object: "event", api_version: "2026-11-18.endive", created: Math.floor(Date.now() / 1000), ...evt });
    return fetch(`${APP}/api/stripe/webhook`, { method: "POST", body: payload, headers: { "stripe-signature": stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET }), "content-type": "application/json" } });
  };
  const subEvent = (id, price) => ({
    id, type: "customer.subscription.updated",
    data: { object: { id: `sub_${run}`, object: "subscription", customer: `cus_${run}`, status: "active", metadata: { organization_id: orgId }, cancel_at_period_end: false, cancel_at: null, trial_end: null,
      items: { object: "list", data: [{ id: "si_1", object: "subscription_item", price: { id: price, object: "price" }, current_period_end: Math.floor(Date.now() / 1000) + 365 * 86400 }] } } },
  });
  ok((await send(subEvent(`evt_${run}_biz`, "price_test_business_yearly"))).status === 200, "yearly Business subscription received from Stripe");
  ok(sql(`select plan_id || ':' || status || ':' || billing_interval from public.subscriptions where organization_id = '${orgId}'`) === "business:active:year", "yearly price recognised: Business, active, billed yearly");

  sql(`
    insert into public.vehicles (organization_id, plate, brand, model, mileage, mileage_updated_at) values
      ('${orgId}', 'AA-100-AA', 'Renault', 'Kangoo', 12000, now()),
      ('${orgId}', 'BB-200-BB', 'Peugeot', 'Partner', 30000, now() - interval '400 days');
    insert into public.drivers (organization_id, full_name, email) values ('${orgId}', '${driverUser.name}', '${driverUser.email}');
    update public.vehicles set driver_id = (select id from public.drivers where organization_id = '${orgId}') where organization_id = '${orgId}' and plate = 'AA-100-AA';
    insert into public.maintenance_records (organization_id, vehicle_id, kind, title, performed_at, mileage, cost, next_due_date)
      select '${orgId}', id, 'oil_change', 'Vidange', '${days(-20)}', 10000, 150, '${days(25)}' from public.vehicles where organization_id = '${orgId}' and plate = 'AA-100-AA';
    insert into public.expenses (organization_id, vehicle_id, category, amount, spent_at)
      select '${orgId}'::uuid, id, 'fuel'::public.expense_category, 250, '${days(-10)}'::date from public.vehicles where organization_id = '${orgId}' and plate = 'AA-100-AA'
      union all select '${orgId}'::uuid, id, 'insurance'::public.expense_category, 600, '${days(-5)}'::date from public.vehicles where organization_id = '${orgId}' and plate = 'BB-200-BB';
    insert into public.vehicle_documents (organization_id, vehicle_id, type, title, file_path, expires_at)
      select '${orgId}'::uuid, id, 'insurance'::public.document_type, 'Attestation assurance', '${orgId}/documents/assurance.pdf', '${days(200)}'::date from public.vehicles where organization_id = '${orgId}' and plate = 'AA-100-AA'
      union all select '${orgId}'::uuid, id, 'invoice'::public.document_type, 'Facture garage secrète', '${orgId}/documents/facture.pdf', null::date from public.vehicles where organization_id = '${orgId}' and plate = 'AA-100-AA';
  `);
  const vehA = sql(`select id from public.vehicles where organization_id = '${orgId}' and plate = 'AA-100-AA'`);
  const vehB = sql(`select id from public.vehicles where organization_id = '${orgId}' and plate = 'BB-200-BB'`);
  const driverId = sql(`select id from public.drivers where organization_id = '${orgId}'`);

  // ------------------------------------------------------------- yearly billing display
  await page.goto(`${APP}/billing?interval=year`);
  await visible(page.getByRole("link", { name: /Annuel/ }), "billing offers a monthly / yearly switch");
  await visible(page.getByText("/an").first(), "yearly prices are displayed");
  await visible(page.getByText("facturation annuelle"), "current billing interval shown");
  await page.goto(`${APP}/billing?interval=month`);
  await visible(page.getByText("/mois").first(), "monthly prices are displayed");

  // ------------------------------------------------------------- failed payment
  sql(`update public.subscriptions set stripe_customer_id = 'cus_${run}' where organization_id = '${orgId}'`);
  const failed = { id: `evt_${run}_fail`, type: "invoice.payment_failed", data: { object: { id: `in_${run}`, object: "invoice", customer: `cus_${run}` } } };
  ok((await send(failed)).status === 200, "failed-payment webhook accepted");
  ok(sql(`select payment_failed_at is not null from public.subscriptions where organization_id = '${orgId}'`) === "t", "failed payment recorded on the subscription");
  ok(sql(`select count(*) from public.notifications where organization_id = '${orgId}' and type = 'payment_failed'`) === "1", "owner notified in the app of the failed payment");
  ok((await send({ ...failed, id: `evt_${run}_fail2` })).status === 200 && sql(`select count(*) from public.notifications where organization_id = '${orgId}' and type = 'payment_failed'`) === "1", "a Stripe retry of the same invoice does not notify twice");
  ok(!!(await mailTo(manager.email, /paiement de votre abonnement/i)), "owner e-mailed about the failed payment");
  await page.goto(`${APP}/billing`);
  await visible(page.getByText("Le dernier paiement a échoué"), "billing page shows the failed-payment banner");
  await send({ id: `evt_${run}_paid`, type: "invoice.paid", data: { object: { id: `in_${run}`, object: "invoice", customer: `cus_${run}` } } });
  ok(sql(`select payment_failed_at is null from public.subscriptions where organization_id = '${orgId}'`) === "t", "paid invoice clears the failed-payment flag");

  // ------------------------------------------------------------- cost per km and vehicle comparison
  await page.goto(`${APP}/expenses`);
  await visible(page.getByText("Comparer les véhicules"), "vehicle comparison shown on the expenses page");
  const rowA = page.locator("tr", { hasText: "AA-100-AA" }).last();
  ok(/0,200\s?€/.test(await rowA.innerText()), "cost per km computed from two mileage readings (400 € / 2 000 km)");
  ok((await page.locator("tr", { hasText: "BB-200-BB" }).last().innerText()).includes("Pas assez de relevés"), "no cost per km invented without enough readings");

  // ------------------------------------------------------------- exports (Excel / PDF)
  const xlsx = await page.request.get(`${APP}/api/export/expenses?format=xlsx`);
  const xb = await xlsx.body();
  ok(xlsx.status() === 200 && xlsx.headers()["content-type"].includes("spreadsheetml") && xb.subarray(0, 2).toString() === "PK", "Excel export of expenses (real .xlsx file)");
  const pdf = await page.request.get(`${APP}/api/export/maintenance?format=pdf`);
  ok(pdf.status() === 200 && (await pdf.body()).subarray(0, 5).toString() === "%PDF-", "PDF export of maintenance");
  const vpdf = await page.request.get(`${APP}/api/export/vehicle?id=${vehA}&format=pdf`);
  ok(vpdf.status() === 200 && (await vpdf.body()).length > 1000, "full vehicle history exported as PDF");
  const vx = await page.request.get(`${APP}/api/export/vehicle?id=${vehA}&format=xlsx`);
  ok(vx.status() === 200 && (await vx.body()).subarray(0, 2).toString() === "PK", "full vehicle history exported as Excel");
  ok((await page.request.get(`${APP}/api/export/vehicle?id=00000000-0000-0000-0000-000000000000&format=pdf`)).status() === 404, "export of an unknown vehicle is refused");
  await page.goto(`${APP}/vehicles/${vehA}?tab=activity`);
  await visible(page.getByRole("link", { name: /PDF/ }), "vehicle page offers the history export");

  // ------------------------------------------------------------- AI: questions and monthly report (demo provider)
  await page.goto(`${APP}/assistant?tab=ask`);
  await page.locator("#question").fill("abc");
  await page.getByRole("button", { name: "Demander" }).click();
  await visible(page.getByText("Posez une question d'au moins quelques mots."), "too-short questions are refused by the server");
  await page.getByRole("button", { name: "Quel véhicule coûte le plus cher ?" }).click();
  await page.getByRole("button", { name: "Demander" }).click();
  await visible(page.getByText("Basé sur 2 véhicule(s), 3 dépense(s) et 1 entretien(s)."), "answer states which data it used");
  await visible(page.getByText(/Mode démonstration/), "demo answer is clearly labelled");
  ok(sql(`select count(*) from public.usage_events where organization_id = '${orgId}' and feature = 'ai_question'`) === "1", "AI question counted in usage statistics");
  await page.goto(`${APP}/assistant?tab=analysis`);
  await page.getByRole("button", { name: "Rapport du mois" }).click();
  await visible(page.getByText("Mensuel · DEMO"), "monthly report generated and stored");

  // ------------------------------------------------------------- notification preferences
  await page.goto(`${APP}/settings`);
  await page.getByLabel("Dépense ajoutée — Dans l'appli").uncheck();
  await page.locator('form:has(input[name="app:expense_added"])').getByRole("button", { name: "Enregistrer" }).click();
  await visible(page.getByText("Préférences enregistrées."), "notification preferences saved");
  ok(sql(`select notification_prefs -> 'app_off' ? 'expense_added' from public.profiles where email = '${manager.email}'`) === "t", "muted type stored on the profile");
  sql(`insert into public.expenses (organization_id, vehicle_id, category, amount, spent_at) values ('${orgId}', '${vehB}', 'repair', 99, current_date)`);
  await page.goto(`${APP}/notifications`);
  ok((await page.getByText("Dépense ajoutée").count()) === 0, "muted notification type hidden from the list");
  await page.goto(`${APP}/settings`);
  await page.getByLabel("Dépense ajoutée — Dans l'appli").check();
  await page.locator('form:has(input[name="app:expense_added"])').getByRole("button", { name: "Enregistrer" }).click();
  await page.getByText("Préférences enregistrées.").waitFor();
  await page.goto(`${APP}/notifications`);
  await visible(page.getByText("Dépense ajoutée"), "re-enabled notification type is shown again");

  // ------------------------------------------------------------- activity journal
  await page.goto(`${APP}/team/history`);
  await visible(page.getByText("Journal des actions"), "activity journal page opens");
  await visible(page.getByText("AA-100-AA").first(), "journal names the vehicles concerned");
  await visible(page.getByText(/a créé/).first(), "journal lists creations");

  // ------------------------------------------------------------- driver invitation (desktop) → driver space (Android)
  await page.goto(`${APP}/drivers/${driverId}`);
  await visible(page.getByText("Véhicules attribués : AA-100-AA"), "driver page lists the assigned vehicles");
  await page.locator("#driver-invite-email").fill(driverUser.email);
  await page.getByRole("button", { name: "Inviter dans l'application" }).click();
  const inviteLink = await mailTo(driverUser.email, /https?:\/\/\S+\/invite\/[\w-]+/);
  ok(inviteLink?.startsWith(`${APP}/invite/`), "driver invitation e-mailed");
  ok(sql(`select role || ':' || (driver_id = '${driverId}') from public.organization_invitations where organization_id = '${orgId}' and email = '${driverUser.email}'`) === "driver:true", "invitation is tied to the driver profile");

  const dCtx = await browser.newContext({ ...devices["Pixel 7"] });
  const drv = watch(await dCtx.newPage(), "driver");
  await drv.goto(inviteLink);
  await drv.goto(`${APP}/signup?invite=${inviteLink.split("/invite/")[1]}&email=${encodeURIComponent(driverUser.email)}`);
  await drv.locator("#full_name").fill(driverUser.name);
  await drv.locator("#password").fill(PASSWORD);
  await drv.locator('input[name="accept_terms"]').check();
  await drv.getByRole("button", { name: "Créer mon compte" }).click();
  await drv.getByRole("heading", { name: "Vérifiez votre boîte mail" }).waitFor();
  await drv.goto(await confirmationLink(driverUser.email));
  await drv.waitForURL(/\/invite\/[^?]+$/);
  await drv.getByRole("button", { name: "Accepter l'invitation" }).click();
  await drv.waitForURL(/\/driver$/);
  ok(true, "driver accepts the invitation and lands in the driver space (Android)");
  ok(sql(`select user_id is not null from public.drivers where id = '${driverId}'`) === "t", "driver profile linked to the new account");
  await visible(drv.getByText("Bonjour Lina"), "driver space greets the driver");
  await visible(drv.locator(".plate", { hasText: "AA-100-AA" }), "driver sees the vehicle assigned to them");
  ok((await drv.locator(".plate", { hasText: "BB-200-BB" }).count()) === 0, "driver does not see other vehicles");
  await visible(drv.getByText("Attestation assurance"), "driver sees the insurance papers");
  ok((await drv.getByText("Facture garage secrète").count()) === 0, "driver does not see invoices");
  ok(await noHorizontalScroll(drv), "driver space fits the phone screen (no horizontal scroll)");
  await drv.screenshot({ path: join(SHOTS, "final-driver-android.png"), fullPage: true });

  for (const path of ["/vehicles", "/expenses", "/dashboard", "/team", "/billing"]) {
    await drv.goto(`${APP}${path}`);
    ok(drv.url().endsWith("/driver"), `driver is sent back to the driver space from ${path}`);
  }
  ok((await drv.request.get(`${APP}/api/export/expenses?format=xlsx`)).status() === 403, "driver cannot download exports");
  await drv.goto(`${APP}/admin`);
  ok((await drv.getByText(/introuvable|404/i).count()) > 0, "admin area does not exist for a customer");

  await drv.goto(`${APP}/driver`);
  await drv.locator('label:has(input[value="problem"])').click();
  await drv.locator("#description").fill("Pneu avant droit sous-gonflé");
  await drv.locator("#mileage").fill("12500");
  await drv.locator("#photos").setInputFiles({ name: "pneu.png", mimeType: "image/png", buffer: PNG });
  await drv.getByRole("button", { name: "Envoyer" }).click();
  await visible(drv.getByText("Signalement envoyé"), "driver sends a report with a photo from the phone");
  ok(sql(`select count(*) || ':' || coalesce(sum(array_length(photo_paths, 1)), 0) from public.vehicle_reports where vehicle_id = '${vehA}' and reporter_user_id is not null`) === "1:1", "report and photo stored on the server");
  ok(sql(`select mileage from public.vehicles where id = '${vehA}'`) === "12500", "reported mileage updates the vehicle");
  await visible(drv.getByText("Pneu avant droit sous-gonflé"), "report appears in the driver's own list");
  await page.goto(`${APP}/notifications`);
  await visible(page.getByText("Signalement d'un conducteur"), "manager notified of the driver report");

  // ------------------------------------------------------------- support: public contact (iPhone) and in-app
  const vCtx = await browser.newContext({ ...devices["iPhone 13"] });
  const vis = watch(await vCtx.newPage(), "visitor");
  await vis.goto(`${APP}/contact`);
  await vis.locator("#support-email").fill(visitor.email);
  await vis.locator("#support-subject").fill(`Démonstration ${run}`);
  await vis.locator("#support-message").fill("Bonjour, je voudrais une démonstration pour 12 véhicules.");
  await vis.getByRole("button", { name: "Envoyer" }).click();
  await visible(vis.getByText("Message envoyé"), "visitor sends a request from the contact page (iPhone)");
  ok(await noHorizontalScroll(vis), "contact page fits the iPhone screen");
  ok(sql(`select count(*) from public.support_tickets where email = '${visitor.email}'`) === "1", "request stored on the server");
  ok(!!(await mailTo("support@autocare.test", new RegExp(`Démonstration ${run}`))), "support team receives a copy by e-mail");
  await vis.goto(`${APP}/contact`);
  await vis.locator("#support-email").fill("pas-un-email");
  await vis.locator("#support-subject").fill("x");
  await vis.locator("#support-message").fill("y");
  await vis.getByRole("button", { name: "Envoyer" }).click();
  ok((await vis.getByText("Message envoyé").count()) === 0 && sql(`select count(*) from public.support_tickets where email = 'pas-un-email'`) === "0", "invalid e-mail refused, nothing shown as sent");

  await page.goto(`${APP}/support`);
  await page.locator("#support-subject").fill(`Question facture ${run}`);
  await page.locator("#support-message").fill("Comment télécharger mes factures ?");
  await page.getByRole("button", { name: "Envoyer" }).click();
  await visible(page.getByText("Message envoyé"), "signed-in user sends a request from the app");
  await page.reload();
  await visible(page.getByText(`Question facture ${run}`), "the user sees their request in « Mes demandes »");

  // ------------------------------------------------------------- platform admin
  await page.goto(`${APP}/admin`);
  ok((await page.getByText("Vue d'ensemble").count()) === 0, "admin area hidden before being listed as platform admin");
  sql(`insert into public.platform_admins (user_id) select id from auth.users where email = '${manager.email}'`);
  await page.goto(`${APP}/admin`);
  await visible(page.getByRole("heading", { name: "Vue d'ensemble" }), "platform admin opens the admin overview");
  await visible(page.getByText("Revenu mensuel récurrent (estimé)"), "overview shows revenue and usage counters");
  await page.goto(`${APP}/admin/usage`);
  ok(Number((await page.locator('tr[data-feature="ai_question"] td').nth(2).innerText()).replace(/\D/g, "")) >= 1, "usage table counts AI questions");
  await page.goto(`${APP}/admin/support`);
  const ticket = page.locator(`[data-ticket="Question facture ${run}"]`);
  await ticket.locator("textarea").fill("Rendez-vous dans Abonnement → Gérer l'abonnement.");
  await ticket.getByRole("button", { name: "Envoyer la réponse" }).click();
  await visible(page.getByText("Réponse envoyée par e-mail."), "admin answers a request");
  ok(!!(await mailTo(manager.email, new RegExp(`Réponse à votre demande : Question facture ${run}`))), "the answer is e-mailed to the user");
  await page.goto(`${APP}/support`);
  await visible(page.getByText("Rendez-vous dans Abonnement"), "the user sees the answer in the app");

  // suspension of the company, seen by its driver; then reactivation
  await page.goto(`${APP}/admin/organizations?q=${encodeURIComponent(manager.org)}`);
  const orgCard = page.locator(`[data-org="${manager.org}"]`);
  await orgCard.locator('input[name="reason"]').fill("Impayé (test)");
  await orgCard.getByRole("button", { name: "Suspendre" }).click();
  await visible(page.getByText("Modification enregistrée."), "admin suspends a company");
  ok(sql(`select disabled_reason from public.organizations where id = '${orgId}'`) === "Impayé (test)", "suspension stored with its reason");
  await drv.goto(`${APP}/driver`);
  await visible(drv.getByText("Compte suspendu"), "members of a suspended company see the suspension screen");
  await visible(drv.getByText("Motif : Impayé (test)"), "the reason is shown");
  await page.goto(`${APP}/admin/organizations?q=${encodeURIComponent(manager.org)}`);
  await page.locator(`[data-org="${manager.org}"]`).getByRole("button", { name: "Réactiver" }).click();
  await page.getByText("Modification enregistrée.").waitFor();
  await drv.goto(`${APP}/driver`);
  await visible(drv.getByText("Bonjour Lina"), "reactivated company works again");
  ok(sql(`select count(*) from public.audit_logs where organization_id = '${orgId}' and action in ('suspended', 'reactivated')`) === "2", "suspension and reactivation written to the company's log");

  // ------------------------------------------------------------- errors are recorded
  await page.goto(`${APP}/admin/errors`);
  await visible(page.getByRole("heading", { name: "Erreurs" }), "technical error list opens");

  // ------------------------------------------------------------- desktop layout of the main pages
  for (const path of ["/dashboard", "/expenses", "/assistant?tab=ask", "/billing", "/team/history"]) {
    await page.goto(`${APP}${path}`);
    ok(await noHorizontalScroll(page), `no horizontal scroll on ${path} (desktop)`);
  }
  await page.screenshot({ path: join(SHOTS, "final-expenses-desktop.png"), fullPage: true });

  ok(errors.length === 0, `no JavaScript errors in the browser${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  console.log(`\nALL FINAL E2E CHECKS PASSED (${passed})`);
} catch (e) {
  console.error(e);
  for (const [i, ctx] of browser.contexts().entries()) for (const [j, p] of ctx.pages().entries()) {
    console.error(`page ${i}-${j}: ${p.url()}`);
    await p.screenshot({ path: join(SHOTS, `final-fail-${i}-${j}.png`), fullPage: true }).catch(() => {});
  }
  process.exitCode = 1;
} finally {
  await browser.close();
}
