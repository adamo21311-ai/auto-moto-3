import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { getDictionaryFor } from "@/i18n/dictionaries";
import { isLocale } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import { escapeHtml, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { logError } from "@/lib/monitoring";
import { stripe, syncSubscription } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Stripe → AutoCare OS. Signature-checked and idempotent (each event id is processed once). */
export async function POST(req: NextRequest) {
  const s = stripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const admin = createAdminClient();
  if (!s || !secret || !admin) return NextResponse.json({ error: "stripe not configured" }, { status: 503 });

  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(raw, req.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  const { error: dup } = await admin.from("stripe_events").insert({ id: event.id, type: event.type });
  if (dup?.code === "23505") return NextResponse.json({ received: true, duplicate: true });
  if (dup) return NextResponse.json({ error: "storage" }, { status: 500 });

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode === "subscription" && session.subscription) {
          const sub = await s.subscriptions.retrieve(typeof session.subscription === "string" ? session.subscription : session.subscription.id);
          if (!sub.metadata?.organization_id && session.client_reference_id) sub.metadata = { ...sub.metadata, organization_id: session.client_reference_id };
          await syncSubscription(admin, sub);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
        await syncSubscription(admin, event.data.object as Stripe.Subscription);
        break;
      case "invoice.payment_failed":
        await paymentFailed(admin, event.data.object as Stripe.Invoice);
        break;
      case "invoice.paid": {
        const orgId = await orgForInvoice(admin, event.data.object as Stripe.Invoice);
        if (orgId) await admin.from("subscriptions").update({ payment_failed_at: null }).eq("organization_id", orgId);
        break;
      }
      default:
        break;
    }
  } catch (e) {
    // Let Stripe retry: forget the event so the retry is processed.
    await admin.from("stripe_events").delete().eq("id", event.id);
    await logError("stripe:webhook", e, { details: { type: event.type, id: event.id } });
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

async function orgForInvoice(admin: Admin, invoice: Stripe.Invoice): Promise<string | null> {
  const customer = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
  if (!customer) return null;
  const { data } = await admin.from("subscriptions").select("organization_id").eq("stripe_customer_id", customer).maybeSingle();
  return data?.organization_id ?? null;
}

/** Failed renewal: flag the subscription, tell owners and admins in the app and by e-mail. */
async function paymentFailed(admin: Admin, invoice: Stripe.Invoice) {
  const orgId = await orgForInvoice(admin, invoice);
  if (!orgId) return;
  await admin.from("subscriptions").update({ payment_failed_at: new Date().toISOString() }).eq("organization_id", orgId);
  const [{ data: org }, { data: members }] = await Promise.all([
    admin.from("organizations").select("name").eq("id", orgId).maybeSingle(),
    admin.from("organization_members").select("user_id").eq("organization_id", orgId).in("role", ["owner", "admin"]),
  ]);
  const ids = (members ?? []).map((m) => m.user_id);
  if (!ids.length) return;
  const { data: profiles } = await admin.from("profiles").select("id, email, locale, email_notifications").in("id", ids);
  const link = `${env.appUrl}/billing`;
  for (const p of profiles ?? []) {
    const ins = await admin.from("notifications").insert({
      organization_id: orgId, user_id: p.id, type: "payment_failed", title: "payment_failed", body: null, link: "/billing",
      dedup_key: `payment_failed:${invoice.id}:${p.id}`,
    }).select("id").maybeSingle();
    // Already notified for this invoice (Stripe retries): no second e-mail.
    if (ins.error || !ins.data) continue;
    if (!p.email) continue;
    const t = getDictionaryFor(isLocale(p.locale) ? p.locale : "fr");
    const text = fmt(t.xBilling.paymentFailedEmail, { org: org?.name ?? "", link });
    const { sent } = await sendEmail({
      to: p.email,
      subject: t.xBilling.paymentFailedSubject,
      text,
      html: `<p>${escapeHtml(fmt(t.xBilling.paymentFailedEmail, { org: org?.name ?? "", link: "" }))}</p><p><a href="${escapeHtml(link)}">${escapeHtml(t.xBilling.updatePayment)}</a></p>`,
    });
    if (sent) await admin.from("notifications").update({ emailed_at: new Date().toISOString() }).eq("id", ins.data.id);
  }
}
