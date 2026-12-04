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

export type BillingInterval = "month" | "year";
type PricedPlan = Pick<Plan, "id"> & { stripe_price_id?: string | null; stripe_price_yearly_id?: string | null };

/**
 * Price per plan and interval: STRIPE_PRICE_STARTER / _PRO / _BUSINESS (monthly) and STRIPE_PRICE_<PLAN>_YEARLY,
 * or plans.stripe_price_id / stripe_price_yearly_id in the database.
 */
export function priceFor(plan: PricedPlan, interval: BillingInterval = "month"): string | null {
  const key = `STRIPE_PRICE_${plan.id.toUpperCase()}`;
  return interval === "year"
    ? process.env[`${key}_YEARLY`] || plan.stripe_price_yearly_id || null
    : process.env[key] || plan.stripe_price_id || null;
}

/** Yearly billing is offered only when every plan has a yearly price. */
export function yearlyAvailable(plans: PricedPlan[]): boolean {
  return plans.length > 0 && plans.every((p) => !!priceFor(p, "year"));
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

  const price = sub.items.data[0]?.price;
  const priceId = price?.id;
  const { data: plans } = await admin.from("plans").select("id, stripe_price_id, stripe_price_yearly_id");
  const plan = (plans ?? []).find((p) => priceFor(p as PricedPlan, "month") === priceId || priceFor(p as PricedPlan, "year") === priceId);
  const interval: BillingInterval = price?.recurring?.interval === "year" || (plan && priceFor(plan as PricedPlan, "year") === priceId) ? "year" : "month";
  const status = STATUS[sub.status] ?? "incomplete";
  const periodEnd = Math.max(0, ...sub.items.data.map((i) => i.current_period_end ?? 0));

  const { error } = await admin
    .from("subscriptions")
    .update({
      ...(plan ? { plan_id: plan.id } : {}),
      status,
      billing_interval: interval,
      // A subscription back to active means the failed payment has been settled.
      ...(status === "active" || status === "trialing" ? { payment_failed_at: null } : {}),
      stripe_customer_id: customerId,
      stripe_subscription_id: sub.id,
      current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
      cancel_at_period_end: sub.cancel_at_period_end || !!sub.cancel_at,
      trial_ends_at: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
    })
    .eq("organization_id", orgId);
  return error ? { ok: false, reason: error.message } : { ok: true };
}
