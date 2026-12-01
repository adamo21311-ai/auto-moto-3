import { SubNav } from "@/components/app/sub-nav";
import { Download, Lock } from "lucide-react";
import { Flash } from "@/components/app/flash";
import { PlanCards } from "@/components/app/plan-cards";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Badge, Notice } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate } from "@/i18n/format";
import { getAppContext, subscriptionIsActive } from "@/lib/context";
import { hasFeature } from "@/lib/features";
import { isStripeConfigured } from "@/lib/stripe";
import { can, type Plan } from "@/lib/types";
import { PlanButton, PortalButton } from "./client";

export async function generateMetadata() {
  return { title: (await getI18n()).t.billing.title };
}

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const sp = await searchParams;
  const { t, locale } = await getI18n();
  const { supabase, org, role, subscription } = await getAppContext();
  const [{ data: plans }, { count }, { data: stripeRow }] = await Promise.all([
    supabase.from("plans").select("*").order("sort_order"),
    supabase.from("vehicles").select("id", { count: "exact", head: true }).eq("organization_id", org.id).is("archived_at", null),
    supabase.from("subscriptions").select("stripe_subscription_id, stripe_customer_id").eq("organization_id", org.id).maybeSingle(),
  ]);
  const active = subscriptionIsActive(subscription);
  const plan = subscription?.plan;
  const used = count ?? 0;
  const pct = plan ? Math.min(100, Math.round((used / plan.vehicle_limit) * 100)) : 0;
  const stripeOn = isStripeConfigured();
  const admin = can.admin(role);
  const paying = !!stripeRow?.stripe_subscription_id && subscription?.status !== "canceled";

  return (
    <div className="mx-auto max-w-[1040px]">
      <PageHeader sub={<SubNav group="account" />} title={t.billing.title} />
      <Flash saved={sp.saved} t={t} />
      {!stripeOn ? <Notice tone="info" className="mb-6">{t.stripe.notConfigured}</Notice> : null}
      {!admin ? <Notice tone="info" className="mb-6">{t.stripe.onlyAdmins}</Notice> : null}
      {!active ? <Notice tone="warning" className="mb-6">{t.billing.trialExpired}</Notice> : null}

      {subscription && plan ? (
        <Card className="mb-8">
          <CardHeader title={t.billing.currentPlan} action={stripeOn && admin && stripeRow?.stripe_customer_id ? <PortalButton label={t.stripe.manage} /> : null} description={stripeOn && admin && stripeRow?.stripe_customer_id ? t.stripe.manageHint : undefined} />
          <div className="grid gap-6 p-5 sm:grid-cols-3">
            <div>
              <p className="text-[13px] text-mute">{t.billing.currentPlan}</p>
              <p className="mt-1 text-[20px] font-bold text-navy-900">{plan.name}</p>
            </div>
            <div>
              <p className="text-[13px] text-mute">{t.billing.status}</p>
              <p className="mt-1.5"><Badge tone={active ? (subscription.status === "trialing" ? "info" : "success") : "warning"}>{t.billing.statuses[subscription.status]}</Badge></p>
              {subscription.status === "trialing" && subscription.trial_ends_at ? <p className="mt-1.5 text-[13px] text-mute">{fmt(t.billing.trialEnds, { date: formatDate(subscription.trial_ends_at, locale) })}</p> : null}
              {subscription.status !== "trialing" && subscription.current_period_end ? (
                <p className="mt-1.5 text-[13px] text-mute">{fmt(subscription.cancel_at_period_end ? t.stripe.cancelAt : t.stripe.renewsOn, { date: formatDate(subscription.current_period_end, locale) })}</p>
              ) : null}
            </div>
            <div>
              <p className="text-[13px] text-mute">{t.billing.usage}</p>
              <p className="tnum mt-1 text-[15px] font-semibold text-ink">{fmt(t.billing.vehiclesUsage, { count: used, limit: plan.vehicle_limit })}</p>
              <div className="mt-2 h-2 rounded-full bg-canvas" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className={`h-2 rounded-full ${pct >= 100 ? "bg-danger-600" : pct >= 80 ? "bg-warning-600" : "bg-electric-600"}`} style={{ width: `${Math.max(pct, 2)}%` }} />
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      <PlanCards
        plans={(plans ?? []) as Plan[]}
        t={t}
        locale={locale}
        currentPlanId={paying ? plan?.id : undefined}
        footer={(p) => {
          const current = paying && p.id === plan?.id;
          if (current) return null;
          return <PlanButton planId={p.id} variant={p.id === "pro" ? "primary" : "secondary"} disabled={!stripeOn || !admin} label={paying ? t.stripe.switchTo : t.stripe.subscribe} />;
        }}
      />
      <p className="mt-4 flex items-center gap-2 text-[13px] text-mute"><Lock className="h-4 w-4" />{t.stripe.secure}</p>

      <Card className="mt-8">
        <CardHeader title={t.exports.title} />
        <div className="flex flex-wrap gap-2 p-5">
          {hasFeature(subscription, "exports") ? (
            (["vehicles", "maintenance", "expenses"] as const).map((k) => (
              <ButtonLink key={k} href={`/api/export/${k}`} variant="secondary" prefetch={false}><Download className="h-4 w-4" />{t.exports[k]}</ButtonLink>
            ))
          ) : (
            <p className="text-[13.5px] text-mute">{fmt(t.upsell.body, { feature: t.billing.features.exports, plan: "Business" })}</p>
          )}
        </div>
      </Card>
    </div>
  );
}
