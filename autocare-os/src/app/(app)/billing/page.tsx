import { PlanCards } from "@/components/app/plan-cards";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Badge, Notice } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate } from "@/i18n/format";
import { getAppContext, subscriptionIsActive } from "@/lib/context";
import type { Plan } from "@/lib/types";

export async function generateMetadata() {
  return { title: (await getI18n()).t.billing.title };
}

export default async function BillingPage() {
  const { t, locale } = await getI18n();
  const { supabase, org, subscription } = await getAppContext();
  const [{ data: plans }, { count }] = await Promise.all([
    supabase.from("plans").select("*").order("sort_order"),
    supabase.from("vehicles").select("id", { count: "exact", head: true }).eq("organization_id", org.id).is("archived_at", null),
  ]);
  const active = subscriptionIsActive(subscription);
  const plan = subscription?.plan;
  const used = count ?? 0;
  const pct = plan ? Math.min(100, Math.round((used / plan.vehicle_limit) * 100)) : 0;

  return (
    <div className="mx-auto max-w-[1040px]">
      <PageHeader title={t.billing.title} />
      <Notice tone="info" className="mb-6">{t.billing.stripeNotReady}</Notice>
      {!active ? <Notice tone="warning" className="mb-6">{t.billing.trialExpired}</Notice> : null}

      {subscription && plan ? (
        <Card className="mb-8">
          <CardHeader title={t.billing.currentPlan} />
          <div className="grid gap-6 p-5 sm:grid-cols-3">
            <div>
              <p className="text-[13px] text-mute">{t.billing.currentPlan}</p>
              <p className="mt-1 text-[20px] font-bold text-navy-900">{plan.name}</p>
            </div>
            <div>
              <p className="text-[13px] text-mute">{t.billing.status}</p>
              <p className="mt-1.5"><Badge tone={active ? (subscription.status === "trialing" ? "info" : "success") : "warning"}>{t.billing.statuses[subscription.status]}</Badge></p>
              {subscription.status === "trialing" && subscription.trial_ends_at ? <p className="mt-1.5 text-[13px] text-mute">{fmt(t.billing.trialEnds, { date: formatDate(subscription.trial_ends_at, locale) })}</p> : null}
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
        currentPlanId={subscription?.status === "trialing" ? undefined : plan?.id}
        footer={(p) => (
          <Button className="w-full" variant={p.id === "pro" ? "primary" : "secondary"} disabled title={fmt(t.common.plannedPhase, { phase: 5 })}>
            {t.billing.choose} · {t.common.comingSoon}
          </Button>
        )}
      />
    </div>
  );
}
