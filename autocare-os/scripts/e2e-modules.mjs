// End-to-end walkthrough of phases 2–5 (AutoScan, maintenance, expenses, documents, drivers, QR codes,
// notifications, AI assistant, Stripe webhook, exports, cron, security headers).
// Needs: local Supabase, the app running with the demo providers and Stripe test placeholders from .env.local:
//   AUTOSCAN_PROVIDER=demo VEHICLE_LOOKUP_PROVIDER=demo AI_PROVIDER=demo CRON_SECRET=… STRIPE_* (any test values)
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
const CRON_SECRET = process.env.CRON_SECRET ?? "local-cron-secret";
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_local_test";
mkdirSync(SHOTS, { recursive: true });

const run = Date.now().toString(36);
const user = { name: "Nora Garage", email: `nora.${run}@example.com`, org: `Garage Nora ${run}` };
const PASSWORD = "correct-horse-battery";
const today = new Date();
const iso = (d) => d.toISOString().slice(0, 10);
const inDays = (n) => iso(new Date(today.getTime() + n * 86400000));

let passed = 0;
const ok = (cond, msg) => { if (!cond) throw new Error(`FAILED: ${msg}`); passed++; console.log(`ok  ${msg}`); };
async function visible(locator, msg, timeout = 10000) {
  try { await locator.filter({ visible: true }).first().waitFor({ state: "visible", timeout }); } catch { throw new Error(`FAILED: ${msg}`); }
  ok(true, msg);
}
const sql = (q) => execSync(`docker exec -i ${DB} psql -U postgres -tA -v ON_ERROR_STOP=1`, { input: q }).toString().trim();

async function confirmationLink(email) {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if (list.messages?.[0]) {
      const full = await (await fetch(`${MAIL}/api/v1/message/${list.messages[0].ID}`)).json();
      const m = (full.Text ?? "").match(/https?:\/\/\S+\/auth\/v1\/verify\S+/);
      if (m) return m[0].replace(/&amp;/g, "&");
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no confirmation e-mail for ${email}`);
}

// Small valid files
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

const browser = await chromium.launch();
// The welcome tour is covered by one dedicated check; every other context starts with it already seen.
const rawNewContext = browser.newContext.bind(browser);
browser.newContext = async (opts) => { const c = await rawNewContext(opts); await c.addInitScript(() => { try { localStorage.setItem("ac_tour_done", "1"); } catch {} }); return c; };
browser.newPage = async (opts) => (await browser.newContext(opts)).newPage();

const errors = [];
const watch = (page, who) => {
  page.on("pageerror", (e) => errors.push(`[${who}] ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("404")) errors.push(`[${who}] ${m.text()}`); });
  return page;
};

try {
  // ------------------------------------------------------------- headers & cron protection
  const head = await fetch(APP, { method: "HEAD" });
  ok(head.headers.get("content-security-policy")?.includes("frame-ancestors 'none'"), "Content-Security-Policy header is set");
  ok(head.headers.get("x-frame-options") === "DENY" && head.headers.get("x-content-type-options") === "nosniff", "anti-clickjacking and nosniff headers are set");
  ok((await fetch(`${APP}/api/cron/notifications`)).status === 401, "cron endpoint refuses calls without the secret");
  ok((await fetch(`${APP}/api/stripe/webhook`, { method: "POST", body: "{}" })).status === 400, "Stripe webhook refuses unsigned payloads");

  // ------------------------------------------------------------- sign up (Pro trial)
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 });
  const page = watch(await ctx.newPage(), "nora");
  await page.goto(`${APP}/signup`);
  await page.getByLabel(/Garage automobile/).check();
  await page.locator("#organization_name").fill(user.org);
  await page.locator("#email").fill(user.email);
  await page.locator("#full_name").fill(user.name);
  await page.locator("#password").fill(PASSWORD);
  await page.locator('input[name="accept_terms"]').check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("heading", { name: "Vérifiez votre boîte mail" }).waitFor();
  await page.goto(await confirmationLink(user.email));
  await page.waitForURL(/\/dashboard$/);
  const orgId = sql(`select organization_id from public.organization_members m join auth.users u on u.id = m.user_id where u.email = '${user.email}'`);
  ok(/^[0-9a-f-]{36}$/.test(orgId), "account and organization created");
  await visible(page.getByRole("link", { name: "Scanner une plaque" }), "navigation shows the scan shortcut");
  ok((await page.getByText("Bientôt").count()) === 0, "no module is labelled 'coming soon' anymore");

  // ------------------------------------------------------------- AutoScan → vehicle record
  await page.goto(`${APP}/autoscan`);
  await visible(page.getByText("Mode démonstration : la lecture renvoie toujours"), "AutoScan clearly labels the demo provider");
  await page.locator('[data-testid="scan-file"]').setInputFiles({ name: "plate.png", mimeType: "image/png", buffer: PNG });
  await visible(page.getByText("Plaque détectée"), "plate read from the uploaded photo");
  ok((await page.getByLabel("Immatriculation").inputValue()) === "AB-123-CD", "detected plate pre-fills the editable field");
  await page.getByLabel("Immatriculation").fill("ab 123 cd");
  await page.getByRole("button", { name: "Rechercher le véhicule" }).click();
  await visible(page.getByText("Données de démonstration"), "demo lookup data is labelled as such");
  await visible(page.getByText("1.5 Blue dCi 100"), "lookup shows the vehicle characteristics");
  await page.getByRole("link", { name: "Créer la fiche véhicule" }).click();
  await page.waitForURL(/\/vehicles\/new\?scan=/);
  await visible(page.getByText("Fiche pré-remplie par AutoScan"), "vehicle form is marked as pre-filled");
  ok((await page.locator("#brand").inputValue()) === "Renault" && (await page.locator("#plate").inputValue()) === "AB-123-CD", "form pre-filled with the confirmed plate and lookup data");
  await page.locator("#mileage").fill("42000");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.waitForURL(/\/vehicles\/[0-9a-f-]{36}\?saved=created/);
  const vehicleUrl = page.url().split("?")[0];
  const vehicleId = vehicleUrl.split("/").pop();
  ok(sql(`select count(*) from public.scan_history where vehicle_id = '${vehicleId}'`) === "1", "scan history is linked to the created vehicle");
  await page.goto(`${APP}/autoscan`);
  await page.locator('[data-testid="scan-file"]').setInputFiles({ name: "plate.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Rechercher le véhicule" }).click();
  await visible(page.getByText("Ce véhicule est déjà dans votre flotte."), "scanning a known plate finds the existing vehicle");

  // ------------------------------------------------------------- maintenance with invoice
  await page.goto(`${APP}/maintenance/new?vehicle=${vehicleId}`);
  await page.locator("#kind").selectOption("oil_change");
  await page.locator("#mileage").fill("43000");
  await page.locator("#cost").fill("189,90");
  await page.locator("#garage_name").fill("Garage du Centre");
  await page.locator("#invoice").setInputFiles({ name: "facture.pdf", mimeType: "application/pdf", buffer: PDF });
  await page.locator("#next_due_date").fill(inDays(10));
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.waitForURL(/saved=maintenance_created/);
  await visible(page.getByText("Intervention enregistrée."), "work order saved");
  await visible(page.getByRole("link", { name: "Voir la facture" }), "invoice attached and downloadable via a signed link");
  await visible(page.getByText(/Prochaine échéance/), "next due date shown on the work order");
  await page.goto(`${APP}/maintenance/new?vehicle=${vehicleId}`);
  await page.locator("#invoice").setInputFiles({ name: "evil.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ not a pdf") });
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await visible(page.getByText("Type de fichier non accepté.").first(), "a file whose content is not really a PDF is refused");

  // ------------------------------------------------------------- expenses
  await page.goto(`${APP}/expenses/new?vehicle=${vehicleId}`);
  await page.locator("#category").selectOption("fuel");
  await page.locator("#amount").fill("75,50");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.waitForURL(/saved=expense_created/);
  await visible(page.getByText("265 €").first(), "expense total includes fuel and the mirrored maintenance cost");
  await visible(page.getByText("Évolution mensuelle"), "Pro trial shows expense statistics");
  ok((await page.getByRole("link", { name: "Exporter en CSV" }).count()) === 0, "CSV export hidden outside the Business plan");

  // ------------------------------------------------------------- documents
  await page.goto(`${APP}/documents`);
  await page.locator("#file").setInputFiles({ name: "assurance.pdf", mimeType: "application/pdf", buffer: PDF });
  await page.locator("#doc-title").fill("Attestation d'assurance");
  await page.locator("#doc-type").selectOption("insurance");
  await page.locator("#doc-vehicle").selectOption(vehicleId);
  await page.locator("#expires_at").fill(inDays(12));
  await page.getByRole("button", { name: "Ajouter un document" }).click();
  await page.waitForURL(/saved=document_uploaded/);
  await visible(page.getByText("Attestation d'assurance"), "document uploaded and listed");
  await page.goto(`${APP}/documents?q=assurance&expiring=1`);
  await visible(page.getByText("Attestation d'assurance"), "search and expiry filter find the document");
  await page.goto(`${APP}/dashboard`);
  await visible(page.getByText("Attestation d'assurance à renouveler"), "expiring document raises a dashboard alert");
  await visible(page.getByText("Vidange à faire"), "upcoming oil change raises a dashboard alert");

  // ------------------------------------------------------------- drivers
  await page.goto(`${APP}/drivers`);
  await page.locator("#d-full_name").fill("Paul Conducteur");
  await page.locator("#d-phone").fill("0600000000");
  await page.getByRole("button", { name: "Ajouter un conducteur" }).click();
  await page.waitForURL(/saved=driver_created/);
  await page.goto(`${vehicleUrl}/edit`);
  await page.locator("#driver_id").selectOption({ label: "Paul Conducteur" });
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.waitForURL(/saved=updated/);
  await visible(page.getByText("Paul Conducteur · 0600000000"), "driver assigned to the vehicle");

  // ------------------------------------------------------------- QR code → driver report
  await page.getByRole("button", { name: "Générer le QR code" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirmer" }).click();
  const qrInput = page.locator('input[readonly][value*="/q/"]');
  await qrInput.waitFor();
  const qrLink = await qrInput.inputValue();
  await visible(page.locator('[role="img"] svg'), "QR code rendered on the vehicle page");
  const svg = await page.request.get(`${APP}/api/qr/${vehicleId}`);
  ok(svg.status() === 200 && (await svg.text()).startsWith("<svg"), "QR code downloadable as SVG");

  const driverCtx = await browser.newContext({ ...devices["iPhone 13"] });
  const driver = watch(await driverCtx.newPage(), "driver");
  await driver.goto(qrLink);
  await visible(driver.locator(".plate", { hasText: "AB-123-CD" }), "driver page shows the plate");
  ok((await driver.getByText("42 000").count()) === 0 && (await driver.getByText("Paul Conducteur").count()) === 0, "driver page hides private vehicle information");
  await driver.getByLabel(/Kilométrage/).first().check();
  await driver.locator("#mileage").fill("50000");
  await driver.locator("#description").fill("Voyant moteur allumé");
  await driver.locator("#photos").setInputFiles({ name: "dash.png", mimeType: "image/png", buffer: PNG });
  await driver.locator("#reporter_name").fill("Paul");
  await driver.getByRole("button", { name: "Envoyer" }).click();
  await visible(driver.getByText("Merci, votre signalement a été transmis"), "anonymous driver report sent with a photo");
  await driver.screenshot({ path: join(SHOTS, "qr-driver-mobile.png"), fullPage: true });

  await page.goto(`${vehicleUrl}?tab=reports`);
  await visible(page.getByText("Voyant moteur allumé"), "report visible to the manager");
  ok((await page.locator('img[src*="/storage/v1/object/sign/documents/"]').count()) > 0, "report photo served through a signed URL");
  await page.goto(vehicleUrl);
  await visible(page.getByText("50 000 km").first(), "reported mileage updated the odometer");
  await page.goto(`${APP}/notifications`);
  await visible(page.getByText("Signalement d'un conducteur"), "manager notified of the driver report");
  await visible(page.locator("aside").getByText(/^\d+$/), "unread badge shown in the navigation");

  // ------------------------------------------------------------- notifications job
  const cron = await fetch(`${APP}/api/cron/notifications`, { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
  const cronJson = await cron.json();
  ok(cron.status === 200 && cronJson.created >= 2, `daily job generated due-date notifications (${cronJson.created})`);
  ok((await (await fetch(`${APP}/api/cron/notifications`, { headers: { Authorization: `Bearer ${CRON_SECRET}` } })).json()).created === 0, "daily job is idempotent");
  await page.goto(`${APP}/notifications`);
  await visible(page.getByText("Assurance à renouveler"), "insurance expiry notification listed");

  // ------------------------------------------------------------- AI invoice reading (demo provider)
  await page.goto(`${APP}/assistant`);
  await visible(page.getByText("Mode démonstration : les résultats « IA »"), "AI demo mode is clearly labelled");
  await page.locator("#invoice").setInputFiles({ name: "facture-garage.pdf", mimeType: "application/pdf", buffer: PDF });
  await page.getByRole("button", { name: "Analyser la facture" }).click();
  await page.waitForURL(/\/assistant\?doc=/);
  await visible(page.getByText("Vérifiez les informations extraites"), "extraction shown for review before saving");
  ok((await page.locator("#cost").inputValue()) === "189.9", "amount pre-filled from the invoice");
  ok(sql(`select count(*) from public.maintenance_records where organization_id = '${orgId}' and description like '%démonstration%'`) === "0", "nothing saved before the user confirms");
  await page.locator("#vehicle_id").selectOption(vehicleId);
  await page.getByRole("button", { name: "Confirmer et enregistrer l'intervention" }).click();
  await page.waitForURL(/saved=maintenance_created/);
  ok(sql(`select count(*) from public.maintenance_records m join public.vehicle_documents d on d.id = m.invoice_document_id where m.vehicle_id = '${vehicleId}' and d.extraction_provider = 'demo'`) === "1", "confirmed work order linked to the analyzed invoice");
  await page.goto(`${APP}/assistant?tab=analysis`);
  await visible(page.getByText("Fonction non incluse dans votre offre"), "expense analysis reserved to the Business plan");

  // ------------------------------------------------------------- Stripe webhook → Business plan
  const stripe = new Stripe("sk_test_local_placeholder");
  const subscription = (price, status = "active") => ({
    id: `evt_${run}_${price}`, object: "event", type: "customer.subscription.updated", api_version: "2026-11-18.endive", created: Math.floor(Date.now() / 1000),
    data: { object: { id: `sub_${run}`, object: "subscription", customer: `cus_${run}`, status, metadata: { organization_id: orgId }, cancel_at_period_end: false, cancel_at: null, trial_end: null,
      items: { object: "list", data: [{ id: "si_1", object: "subscription_item", price: { id: price, object: "price" }, current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400 }] } } },
  });
  const send = async (evt, secret = WEBHOOK_SECRET) => {
    const payload = JSON.stringify(evt);
    return fetch(`${APP}/api/stripe/webhook`, { method: "POST", body: payload, headers: { "stripe-signature": stripe.webhooks.generateTestHeaderString({ payload, secret }), "content-type": "application/json" } });
  };
  ok((await send(subscription("price_test_business"), "whsec_wrong")).status === 400, "webhook signed with a wrong secret is refused");
  ok((await send(subscription("price_test_business"))).status === 200, "signed webhook accepted");
  ok((await (await send(subscription("price_test_business"))).json()).duplicate === true, "replayed webhook event is ignored (idempotent)");
  ok(sql(`select plan_id || ':' || status from public.subscriptions where organization_id = '${orgId}'`) === "business:active", "webhook switched the organization to Business / active");
  await page.goto(`${APP}/billing`);
  await visible(page.getByText(/Renouvellement le/), "billing page shows the renewal date");
  await visible(page.getByRole("button", { name: "Gérer l'abonnement" }), "customer portal button available");

  await page.goto(`${APP}/assistant?tab=analysis`);
  await visible(page.getByText("Analyse calculée à partir de vos données"), "rule-based expense analysis available on Business");
  await page.getByRole("button", { name: "Rapport sur 12 mois" }).click();
  await visible(page.getByText("Rapport de démonstration").first(), "smart report generated and stored (demo text labelled)");
  await page.getByRole("button", { name: "Rapport du mois" }).click();
  await visible(page.getByText("Mensuel · DEMO"), "monthly report generated and stored");

  const csv = await page.request.get(`${APP}/api/export/expenses?period=12m`);
  const csvText = await csv.text();
  ok(csv.status() === 200 && csvText.includes("Carburant") && csvText.includes("AB-123-CD"), "Business CSV export of expenses");
  const csvV = await page.request.get(`${APP}/api/export/vehicles`);
  ok((await csvV.text()).includes("Renault"), "CSV export of vehicles");

  // ------------------------------------------------------------- downgrade & cancellation
  await send({ ...subscription("price_test_starter"), id: `evt_${run}_down` });
  await page.goto(`${APP}/autoscan`);
  await visible(page.getByText("Fonction non incluse dans votre offre"), "downgrade to Starter removes AutoScan immediately");
  ok((await page.request.get(`${APP}/api/export/expenses`)).status() === 403, "exports refused by the server after downgrade");
  await send({ ...subscription("price_test_starter", "canceled"), id: `evt_${run}_cancel` });
  await page.goto(`${APP}/vehicles/new`);
  await visible(page.getByText("Votre essai est terminé"), "canceled subscription blocks new vehicles (data stays readable)");
  await page.goto(vehicleUrl);
  await visible(page.locator(".plate", { hasText: "AB-123-CD" }), "vehicle still readable after cancellation");

  // ------------------------------------------------------------- isolation of public & private files
  const other = await browser.newContext();
  const anon = watch(await other.newPage(), "anon");
  const res = await anon.goto(`${APP}/api/qr/${vehicleId}`);
  ok(res.url().includes("/login"), "QR download requires a session");
  const fakeQr = await anon.goto(`${APP}/q/this-token-does-not-exist-123`);
  ok(fakeQr.status() === 200 && (await anon.getByText("n'est pas valide").count()) > 0, "unknown QR code shows a neutral error");

  await page.goto(`${APP}/dashboard`);
  await page.locator("aside").getByRole("button", { name: "Mode sombre" }).click();
  await page.locator('[data-theme="dark"]').waitFor();
  await page.reload();
  ok((await page.locator('[data-theme="dark"]').count()) === 1, "dark mode can be switched on and is remembered");
  await page.locator("aside").getByRole("button", { name: "Mode clair" }).click();
  await page.locator('[data-theme="light"]').waitFor();
  ok(true, "light mode restored");

  ok(errors.length === 0, `no JavaScript errors in the browser${errors.length ? `:\n${errors.join("\n")}` : ""}`);
  console.log(`\nALL MODULE E2E CHECKS PASSED (${passed})`);
} catch (e) {
  for (const [i, c] of browser.contexts().entries()) for (const [j, p] of c.pages().entries()) {
    await p.screenshot({ path: join(SHOTS, `mfail-${i}-${j}.png`), fullPage: true }).catch(() => {});
    console.error(`page ${i}-${j}: ${p.url()}`);
  }
  console.error(errors.join("\n"));
  throw e;
} finally {
  await browser.close();
}
