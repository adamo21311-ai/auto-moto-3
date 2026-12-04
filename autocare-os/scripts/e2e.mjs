// End-to-end walkthrough against a local Supabase (npm run db:start) and the app (npm run dev / start).
// Signs up real users, confirms them through Mailpit, and checks the main Phase 1 flows plus tenant isolation.
// Usage: APP_URL=http://localhost:3000 MAILPIT_URL=http://127.0.0.1:54324 node scripts/e2e.mjs
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const APP = process.env.APP_URL ?? "http://localhost:3000";
const MAIL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const SHOTS = process.env.SHOTS_DIR ?? join(tmpdir(), "autocare-e2e");
const DB_CONTAINER = process.env.DB_CONTAINER ?? "supabase_db_autocare-os";
mkdirSync(SHOTS, { recursive: true });

const run = Date.now().toString(36);
const users = {
  alice: { name: "Alice Martin", email: `alice.${run}@example.com`, org: `Flotte Martin ${run}` },
  bob: { name: "Bob Durand", email: `bob.${run}@example.com` },
  eve: { name: "Eve Outsider", email: `eve.${run}@example.com`, org: `Autre société ${run}` },
};
const PASSWORD = "correct-horse-battery";

let passed = 0;
function ok(cond, msg) {
  if (!cond) throw new Error(`FAILED: ${msg}`);
  passed++;
  console.log(`ok  ${msg}`);
}
async function visible(locator, msg) {
  try {
    await locator.filter({ visible: true }).first().waitFor({ state: "visible", timeout: 10000 });
  } catch {
    throw new Error(`FAILED: ${msg}`);
  }
  ok(true, msg);
}
const sql = (q) => execSync(`docker exec -i ${DB_CONTAINER} psql -U postgres -tA -v ON_ERROR_STOP=1`, { input: q }).toString().trim();

async function confirmationLink(email) {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const list = await res.json();
    const msg = list.messages?.[0];
    if (msg) {
      const full = await (await fetch(`${MAIL}/api/v1/message/${msg.ID}`)).json();
      const m = (full.Text ?? "").match(/https?:\/\/\S+\/auth\/v1\/verify\S+/);
      if (m) return m[0].replace(/&amp;/g, "&");
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no confirmation e-mail for ${email}`);
}

async function signup(page, user, { invite } = {}) {
  await page.goto(invite ? `${APP}/signup?invite=${invite}&email=${encodeURIComponent(user.email)}` : `${APP}/signup`);
  if (!invite) {
    await page.getByLabel(/Entreprise|Company/).check();
    await page.locator("#organization_name").fill(user.org);
    await page.locator("#email").fill(user.email);
  }
  await page.locator("#full_name").fill(user.name);
  await page.locator("#password").fill(PASSWORD);
  await page.locator('input[name="accept_terms"]').check();
  await page.getByRole("button", { name: /Créer mon compte|Create my account/ }).click();
  await page.getByRole("heading", { name: /Vérifiez votre boîte mail|Check your inbox/ }).waitFor();
  await page.goto(await confirmationLink(user.email));
}

// 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const browser = await chromium.launch();
// The welcome tour is covered by one dedicated check; every other context starts with it already seen.
const rawNewContext = browser.newContext.bind(browser);
browser.newContext = async (opts) => { const c = await rawNewContext(opts); await c.addInitScript(() => { try { localStorage.setItem("ac_tour_done", "1"); } catch {} }); return c; };
browser.newPage = async (opts) => (await browser.newContext(opts)).newPage();

const pageErrors = [];
const watch = (page, who) => {
  page.on("pageerror", (e) => pageErrors.push(`[${who}] ${e.message}`));
  page.on("console", (m) => {
    // The isolation check deliberately requests another organization's vehicle and expects a 404.
    if (m.type() === "error" && !(who === "eve" && m.text().includes("404"))) pageErrors.push(`[${who}] console: ${m.text()}`);
  });
  return page;
};
try {
  // ------------------------------------------------------------- landing & guards
  const anon = watch(await browser.newPage(), "anon");
  await anon.goto(APP);
  await visible(anon.getByRole("heading", { name: "Gérez vos véhicules intelligemment." }), "landing page shows the hero title");
  await visible(anon.getByText("19 €"), "landing shows the real plan prices");
  await anon.goto(`${APP}/dashboard`);
  ok(anon.url().includes("/login?next=%2Fdashboard"), "protected pages redirect to login");

  // ------------------------------------------------------------- alice signs up
  const aliceCtx = await rawNewContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 });
  const alice = watch(await aliceCtx.newPage(), "alice");
  await signup(alice, users.alice);
  await alice.waitForURL(/\/dashboard$/);
  const tour = alice.getByRole("dialog", { name: "Accueil" });
  await visible(tour, "first visit opens the welcome tour");
  await alice.getByRole("button", { name: "Suivant" }).click();
  await visible(alice.getByRole("dialog", { name: "Véhicules" }), "tour explains the Vehicles section");
  await alice.getByRole("button", { name: "Suivant" }).click();
  await alice.getByRole("button", { name: "C'est parti !" }).click();
  ok((await alice.getByRole("dialog").count()) === 0, "tour closes at the end");
  await alice.reload();
  await alice.waitForTimeout(500);
  ok((await alice.getByRole("dialog").count()) === 0, "tour is shown only once");
  await visible(alice.getByRole("heading", { name: "Bonjour Alice" }), "confirmed signup lands on the dashboard");
  await visible(alice.getByText("Ajoutez votre premier véhicule"), "empty dashboard shows the empty state");
  await visible(alice.getByText(users.alice.org), "organization created from the signup form");

  // ------------------------------------------------------------- vehicle CRUD
  await alice.goto(`${APP}/vehicles/new`);
  await alice.locator("#plate").fill("ab-123-cd");
  await alice.locator("#brand").fill("Renault");
  await alice.locator("#model").fill("Clio");
  await alice.locator("#fuel").selectOption("diesel");
  await alice.locator("#year").fill("2021");
  await alice.locator("#mileage").fill("42000");
  await alice.locator("#photo").setInputFiles({ name: "car.png", mimeType: "image/png", buffer: PNG });
  await alice.getByRole("button", { name: "Enregistrer" }).click();
  await alice.waitForURL(/\/vehicles\/[0-9a-f-]{36}\?saved=created/);
  const vehicleUrl = alice.url().split("?")[0];
  const vehicleId = vehicleUrl.split("/").pop();
  await visible(alice.getByText("Véhicule ajouté."), "vehicle created");
  await visible(alice.locator(".plate", { hasText: "AB-123-CD" }), "plate normalized to upper case");
  ok((await alice.locator('img[src*="/storage/v1/object/sign/vehicle-photos/"]').count()) > 0, "photo stored privately and served with a signed URL");

  await alice.goto(`${APP}/vehicles/new`);
  await alice.locator("#plate").fill("AB 123 CD");
  await alice.getByRole("button", { name: "Enregistrer" }).click();
  await alice.getByText("Un véhicule avec cette immatriculation existe déjà.").waitFor();
  ok(true, "duplicate plate refused with a clear message");
  await alice.locator("#plate").fill("");
  await alice.getByRole("button", { name: "Enregistrer" }).click();
  await alice.getByText("Champ obligatoire.").first().waitFor();
  ok(true, "server-side validation shows field errors");

  await alice.goto(`${vehicleUrl}/edit`);
  await alice.locator("#mileage").fill("45500");
  await alice.locator("#status").selectOption("immobilized");
  await alice.getByRole("button", { name: "Enregistrer" }).click();
  await alice.waitForURL(/saved=updated/);
  await visible(alice.getByText("45 500 km"), "vehicle updated");
  await alice.goto(`${vehicleUrl}?tab=history`);
  await visible(alice.getByText("42 000 km → 45 500 km"), "history tab shows the audited change");

  await alice.goto(`${APP}/vehicles?q=clio`);
  await visible(alice.locator("[data-vehicle-card] .plate", { hasText: "AB-123-CD" }), "search by model finds the vehicle");
  await alice.goto(`${APP}/vehicles?q=zzz`);
  await visible(alice.getByText("Aucun véhicule ne correspond"), "search with no result shows an empty state");

  // Seed one maintenance record through SQL (the maintenance UI ships in phase 2) to exercise dashboard aggregates.
  sql(`insert into public.maintenance_records (organization_id, vehicle_id, kind, title, performed_at, mileage, cost, next_due_date)
       select organization_id, id, 'oil_change', 'Vidange', current_date, 45500, 189.90, current_date + 12 from public.vehicles where id = '${vehicleId}';`);
  await alice.goto(`${APP}/dashboard`);
  await visible(alice.getByText("Véhicule immobilisé"), "immobilized vehicle raises an alert");
  await visible(alice.getByText("Vidange à faire"), "upcoming maintenance raises an alert");
  await visible(alice.getByText("190 €"), "monthly expenses include the mirrored maintenance cost");
  await alice.screenshot({ path: join(SHOTS, "dashboard-desktop.png"), fullPage: true });

  // ------------------------------------------------------------- invitation flow
  await alice.goto(`${APP}/team`);
  await alice.locator("#invite-email").fill(users.bob.email);
  await alice.locator("#invite-role").selectOption("viewer");
  await alice.getByRole("button", { name: "Envoyer l'invitation" }).click();
  // Without an e-mail provider the link is shown on screen; with one, it arrives by e-mail.
  const linkInput = alice.locator('input[readonly][value*="/invite/"]');
  const emailed = alice.getByText(`Invitation envoyée par e-mail à ${users.bob.email}`);
  await linkInput.or(emailed).first().waitFor();
  let inviteLink;
  if (await linkInput.count()) {
    inviteLink = await linkInput.inputValue();
  } else {
    for (let i = 0; i < 40 && !inviteLink; i++) {
      const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${users.bob.email}`)}`)).json();
      for (const m of list.messages ?? []) {
        const full = await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json();
        inviteLink = (full.Text ?? "").match(/https?:\/\/\S+\/invite\/[\w-]+/)?.[0] ?? inviteLink;
      }
      if (!inviteLink) await new Promise((r) => setTimeout(r, 500));
    }
  }
  ok(inviteLink?.startsWith(`${APP}/invite/`), "invitation link delivered (on screen or by e-mail)");
  const token = inviteLink.split("/invite/")[1];

  const bobCtx = await browser.newContext({ ...devices["iPhone 13"] });
  const bob = watch(await bobCtx.newPage(), "bob");
  await bob.goto(inviteLink);
  await visible(bob.getByText(`rejoindre ${users.alice.org} en tant que lecteur`), "invitation page previews organization and role");
  await signup(bob, users.bob, { invite: token });
  await bob.waitForURL(/\/invite\/[^?]+$/);
  await bob.getByRole("button", { name: "Accepter l'invitation" }).click();
  await bob.waitForURL(/\/dashboard$/);
  await bob.goto(`${APP}/vehicles`);
  await visible(bob.locator(".plate", { hasText: "AB-123-CD" }), "invited viewer sees the shared fleet (mobile)");
  ok((await bob.getByRole("link", { name: "Ajouter un véhicule" }).count()) === 0, "viewer has no add button");
  await bob.goto(`${APP}/vehicles/new`);
  ok(bob.url().endsWith("/vehicles"), "viewer is redirected away from the create form");
  await bob.goto(`${APP}/dashboard`);
  await bob.screenshot({ path: join(SHOTS, "dashboard-mobile.png"), fullPage: true });
  await bob.goto(inviteLink);
  await visible(bob.getByText("Cette invitation a déjà été utilisée."), "invitation link is single-use");

  // ------------------------------------------------------------- isolation between organizations
  const eveCtx = await browser.newContext();
  const eve = watch(await eveCtx.newPage(), "eve");
  await signup(eve, users.eve);
  await eve.waitForURL(/\/dashboard$/);
  const res = await eve.goto(vehicleUrl);
  ok(res?.status() === 404, "another organization's vehicle returns 404");
  await eve.goto(`${APP}/vehicles`);
  ok((await eve.locator(".plate", { hasText: "AB-123-CD" }).count()) === 0, "another organization's vehicles never listed");

  // ------------------------------------------------------------- server-side quota
  sql(`update public.subscriptions set plan_id = 'starter' where organization_id = (select organization_id from public.vehicles where id = '${vehicleId}');
       insert into public.vehicles (organization_id, plate) select organization_id, 'QUOTA-' || g from public.vehicles, generate_series(1, 4) g where id = '${vehicleId}';`);
  await alice.goto(`${APP}/vehicles/new`);
  await visible(alice.getByText("Vous avez atteint la limite de véhicules"), "create page warns when the quota is reached");
  await alice.locator("#plate").fill("OVER-LIMIT");
  await alice.getByRole("button", { name: "Enregistrer" }).click();
  await alice.getByRole("alert").filter({ hasText: "limite de véhicules" }).waitFor();
  ok(true, "6th vehicle refused by the server on the Starter plan");

  // ------------------------------------------------------------- language
  await alice.goto(`${APP}/dashboard`);
  await alice.locator("aside select").last().selectOption("en");
  await alice.getByRole("heading", { name: "Hi Alice" }).waitFor();
  ok(true, "switching to English translates the interface");
  await alice.goto(vehicleUrl);
  await alice.screenshot({ path: join(SHOTS, "vehicle-en.png"), fullPage: true });

  await anon.setViewportSize({ width: 1360, height: 900 });
  await anon.goto(APP);
  await anon.screenshot({ path: join(SHOTS, "landing.png") });

  ok(pageErrors.length === 0, `no JavaScript errors in the browser${pageErrors.length ? `:\n${pageErrors.join("\n")}` : ""}`);
  writeFileSync(join(SHOTS, "result.txt"), `${passed} checks passed\n`);
  console.log(`\nALL E2E CHECKS PASSED (${passed}) — screenshots in ${SHOTS}`);
} catch (e) {
  // Leave evidence behind for debugging.
  for (const [i, ctx] of browser.contexts().entries()) {
    for (const [j, page] of ctx.pages().entries()) {
      await page.screenshot({ path: join(SHOTS, `failure-${i}-${j}.png`), fullPage: true }).catch(() => {});
      console.error(`page ${i}-${j}: ${page.url()}`);
    }
  }
  console.error(pageErrors.join("\n"));
  throw e;
} finally {
  await browser.close();
}
