"use server";

import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { env } from "@/lib/env";
import { automaticTax, isStripeConfigured, priceFor, stripe, syncSubscription, type BillingInterval } from "@/lib/stripe";
import { logError } from "@/lib/monitoring";
import { createAdminClient } from "@/lib/supabase/admin";
import { can, type ActionState, type Plan } from "@/lib/types";

async function customerId(ctx: Awaited<ReturnType<typeof getAppContext>>): Promise<string> {
  const admin = createAdminClient()!;
  const { data } = await admin.from("subscriptions").select("stripe_customer_id").eq("organization_id", ctx.org.id).maybeSingle();
  if (data?.stripe_customer_id) return data.stripe_customer_id;
  const customer = await stripe()!.customers.create({
    name: ctx.org.name,
    email: ctx.user.email ?? undefined,
    metadata: { organization_id: ctx.org.id },
  });
  await admin.from("subscriptions").update({ stripe_customer_id: customer.id }).eq("organization_id", ctx.org.id);
  return customer.id;
}

/** Subscribe (Stripe Checkout) or switch plan on an existing Stripe subscription. */
export async function choosePlan(planId: string, interval: BillingInterval = "month"): Promise<ActionState> {
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  if (!can.admin(ctx.role)) return { error: t.stripe.onlyAdmins };
  if (!isStripeConfigured()) return { error: t.moduleErrors.paymentNotConfigured };
  if (interval !== "month" && interval !== "year") return { error: t.validation.invalid };
  const { data: plan } = await ctx.supabase.from("plans").select("id, stripe_price_id, stripe_price_yearly_id").eq("id", planId).maybeSingle();
  const price = plan ? priceFor(plan as Plan & { stripe_price_id: string | null; stripe_price_yearly_id: string | null }, interval) : null;
  if (!price) return { error: t.errors.notFound };

  let url: string;
  try {
    const s = stripe()!;
    const { data: row } = await createAdminClient()!.from("subscriptions").select("stripe_subscription_id").eq("organization_id", ctx.org.id).maybeSingle();
    const existing = row?.stripe_subscription_id ? await s.subscriptions.retrieve(row.stripe_subscription_id) : null;
    if (existing && !["canceled", "incomplete_expired"].includes(existing.status)) {
      // Plan change with proration, applied by Stripe and mirrored by the webhook.
      const updated = await s.subscriptions.update(existing.id, {
        items: [{ id: existing.items.data[0].id, price }],
        proration_behavior: "create_prorations",
        cancel_at_period_end: false,
        ...(automaticTax() ? { automatic_tax: { enabled: true } } : {}),
        metadata: { organization_id: ctx.org.id },
      });
      await syncSubscription(createAdminClient()!, updated);
      url = `${env.appUrl}/billing?saved=checkout_success`;
    } else {
      const session = await s.checkout.sessions.create({
        mode: "subscription",
        customer: await customerId(ctx),
        client_reference_id: ctx.org.id,
        line_items: [{ price, quantity: 1 }],
        subscription_data: { metadata: { organization_id: ctx.org.id } },
        allow_promotion_codes: true,
        ...(automaticTax()
          ? { automatic_tax: { enabled: true }, billing_address_collection: "required" as const, tax_id_collection: { enabled: true }, customer_update: { address: "auto" as const, name: "auto" as const } }
          : {}),
        locale: locale === "fr" ? "fr" : "en",
        success_url: `${env.appUrl}/billing?saved=checkout_success`,
        cancel_url: `${env.appUrl}/billing?saved=checkout_canceled`,
      });
      if (!session.url) return { error: t.moduleErrors.paymentFailed };
      url = session.url;
    }
  } catch (e) {
    await logError("stripe:choosePlan", e, { userId: ctx.user.id, orgId: ctx.org.id, details: { planId, interval } });
    return { error: t.moduleErrors.paymentFailed };
  }
  redirect(url);
}

/** Stripe customer portal: invoices, payment method, plan change and cancellation. */
export async function openPortal(): Promise<ActionState> {
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  if (!can.admin(ctx.role)) return { error: t.stripe.onlyAdmins };
  if (!isStripeConfigured()) return { error: t.moduleErrors.paymentNotConfigured };
  let url: string;
  try {
    const session = await stripe()!.billingPortal.sessions.create({
      customer: await customerId(ctx),
      return_url: `${env.appUrl}/billing`,
      ...(process.env.STRIPE_PORTAL_CONFIGURATION ? { configuration: process.env.STRIPE_PORTAL_CONFIGURATION } : {}),
      locale: locale === "fr" ? "fr" : "en",
    });
    url = session.url;
  } catch (e) {
    await logError("stripe:portal", e, { userId: ctx.user.id, orgId: ctx.org.id });
    return { error: t.moduleErrors.paymentFailed };
  }
  redirect(url);
}
