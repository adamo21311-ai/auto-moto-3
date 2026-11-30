import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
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
      default:
        break;
    }
  } catch (e) {
    // Let Stripe retry: forget the event so the retry is processed.
    await admin.from("stripe_events").delete().eq("id", event.id);
    console.error("[stripe] webhook", event.type, (e as Error).message);
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
