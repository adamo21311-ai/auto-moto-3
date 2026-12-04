// One-time Stripe setup: products + monthly and yearly prices, webhook endpoint, customer portal configuration.
// Usage: STRIPE_SECRET_KEY=sk_live_… APP_URL=https://your-domain node scripts/setup-stripe.mjs
// Safe to re-run: prices are found again by their lookup key; an existing webhook for the same URL is reused.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Stripe = require("stripe");

const key = process.env.STRIPE_SECRET_KEY;
const appUrl = (process.env.APP_URL ?? "").replace(/\/$/, "");
if (!key || !/^https?:\/\//.test(appUrl)) {
  console.error("Set STRIPE_SECRET_KEY and APP_URL (https://…).");
  process.exit(1);
}
const base = process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null; // stripe-mock for tests
const stripe = new Stripe(key, base ? { host: base.hostname, port: Number(base.port), protocol: base.protocol.replace(":", "") } : undefined);
// "inclusive" = the displayed price already includes VAT (consumer-friendly); use "exclusive" for B2B pricing.
const taxBehavior = process.env.STRIPE_TAX_BEHAVIOR === "exclusive" ? "exclusive" : "inclusive";

const PLANS = [
  { id: "starter", name: "AutoCare OS Starter", amount: 1900, description: "Jusqu'à 5 véhicules" },
  { id: "pro", name: "AutoCare OS Pro", amount: 3900, description: "Jusqu'à 20 véhicules, AutoScan, IA factures, QR codes" },
  { id: "business", name: "AutoCare OS Business", amount: 7900, description: "Jusqu'à 60 véhicules, analyses IA, exports" },
];

const env = {};
const prices = [];
// Monthly price, and a yearly price at 10 months (2 months free). Both live on the same product.
for (const plan of PLANS) {
  let productId = null;
  const ids = [];
  for (const interval of ["month", "year"]) {
    const lookup = `autocare_${plan.id}_${interval === "month" ? "monthly" : "yearly"}`;
    const found = (await stripe.prices.list({ lookup_keys: [lookup], active: true, limit: 1 })).data[0];
    let price = found && found.lookup_key === lookup ? found : null;
    if (!price) {
      if (!productId) productId = (await stripe.products.create({ name: plan.name, description: plan.description, metadata: { autocare_plan: plan.id } })).id;
      price = await stripe.prices.create({
        product: productId, currency: "eur", unit_amount: interval === "month" ? plan.amount : plan.amount * 10, recurring: { interval },
        lookup_key: lookup, tax_behavior: taxBehavior, metadata: { autocare_plan: plan.id },
      });
      console.log(`created ${plan.id} ${interval}: ${price.id}`);
    } else {
      console.log(`found ${plan.id} ${interval}: ${price.id}`);
    }
    productId = typeof price.product === "string" ? price.product : price.product.id;
    env[`STRIPE_PRICE_${plan.id.toUpperCase()}${interval === "year" ? "_YEARLY" : ""}`] = price.id;
    ids.push(price.id);
  }
  prices.push({ product: productId, prices: ids });
}

const webhookUrl = `${appUrl}/api/stripe/webhook`;
const events = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "customer.subscription.paused", "customer.subscription.resumed", "invoice.payment_failed", "invoice.paid"];
const existing = (await stripe.webhookEndpoints.list({ limit: 100 })).data.find((w) => w.url === webhookUrl);
if (existing) {
  await stripe.webhookEndpoints.update(existing.id, { enabled_events: events });
  console.log(`webhook already exists (${existing.id}); its signing secret is shown in the Stripe dashboard.`);
} else {
  const hook = await stripe.webhookEndpoints.create({ url: webhookUrl, enabled_events: events, description: "AutoCare OS" });
  if (hook.secret) env.STRIPE_WEBHOOK_SECRET = hook.secret;
  else console.log("copy the webhook signing secret from the Stripe dashboard (Developers → Webhooks).");
  console.log(`created webhook ${hook.id}`);
}

const portal = await stripe.billingPortal.configurations.create({
  business_profile: { headline: "AutoCare OS", privacy_policy_url: `${appUrl}/legal/privacy`, terms_of_service_url: `${appUrl}/legal/terms` },
  features: {
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id", "name"] },
    subscription_cancel: { enabled: true, mode: "at_period_end" },
    subscription_update: { enabled: true, default_allowed_updates: ["price"], proration_behavior: "create_prorations", products: prices },
  },
});
env.STRIPE_PORTAL_CONFIGURATION = portal.id;
console.log(`created customer portal configuration ${portal.id}`);

console.log("\nAdd these variables to your hosting provider (server-side only):\n");
for (const [k, v] of Object.entries(env)) console.log(`${k}=${v}`);
if (taxBehavior === "inclusive") console.log("\nPrices are VAT-inclusive. To let Stripe compute VAT, enable Stripe Tax and set STRIPE_AUTOMATIC_TAX=true.");
