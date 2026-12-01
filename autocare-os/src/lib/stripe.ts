import "server-only";
import Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Plan, SubscriptionStatus } from "./types";

let client: Stripe | null | undefined;
/** Stripe client, or null when STRIPE_SECRET_KEY is not configured. */
export function stripe(): Stripe | null {
  if (client === undefined) {
    // STRIPE_API_BASE only serves local testing against stripe-mock (http://localhost:12111).
    const base = process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null;
    client = process.env.STRIPE_SECRET_KEY
      ? new Stripe(process.env.STRIPE_SECRET_KEY, base ? { host: base.hostname, port: Number(base.port), protocol: base.protocol.replace(":", "") as "http" | "https" } : undefined)
      : null;
  }
  return client;
}

/** STRIPE_AUTOMATIC_TAX=true: Stripe Tax computes VAT, collects the billing address and business VAT numbers. */
export const automaticTax = () => process.env.STRIPE_AUTOMATIC_TAX === "true";

/** Price per plan: STRIPE_PRICE_STARTER / _PRO / _BUSINESS, or plans.stripe_price_id in the database. */
export function priceFor(plan: Pick<Plan, "id"> & { stripe_price_id?: string | null }): string | null {
  return process.env[`STRIPE_PRICE_${plan.id.toUpperCase()}`] || plan.stripe_price_id || null;
}

export function isStripeConfigured(): boolean {
  return !!process.env.STRIPE_SECRET_KEY && !!process.env.SUPABASE_SERVICE_ROLE_KEY && ["starter", "pro", "business"].every((id) => !!priceFor({ id: id as Plan["id"] }));
}

const STATUS: Record<string, SubscriptionStatus> = {
  active: "active",
  trialing: "trialing",
  past_due: "past_due",
  canceled: "canceled",
  incomplete: "incomplete",
  incomplete_expired: "canceled",
  unpaid: "unpaid",
  paused: "unpaid",
};

/** Writes a Stripe subscription onto the organization's row (service-role client). */
export async function syncSubscription(admin: SupabaseClient, sub: Stripe.Subscription): Promise<{ ok: boolean; reason?: string }> {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  let orgId = sub.metadata?.organization_id;
  if (!orgId) {
    const { data } = await admin.from("subscriptions").select("organization_id").eq("stripe_customer_id", customerId).maybeSingle();
    orgId = data?.organization_id;
  }
  if (!orgId) return { ok: false, reason: "organization not found" };

  const priceId = sub.items.data[0]?.price.id;
  const { data: plans } = await admin.from("plans").select("id, stripe_price_id");
  const plan = (plans ?? []).find((p) => priceFor(p as Plan & { stripe_price_id: string | null }) === priceId);
  const periodEnd = Math.max(0, ...sub.items.data.map((i) => i.current_period_end ?? 0));

  const { error } = await admin
    .from("subscriptions")
    .update({
      ...(plan ? { plan_id: plan.id } : {}),
      status: STATUS[sub.status] ?? "incomplete",
      stripe_customer_id: customerId,
      stripe_subscription_id: sub.id,
      current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
      cancel_at_period_end: sub.cancel_at_period_end || !!sub.cancel_at,
      trial_ends_at: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
    })
    .eq("organization_id", orgId);
  return error ? { ok: false, reason: error.message } : { ok: true };
}
