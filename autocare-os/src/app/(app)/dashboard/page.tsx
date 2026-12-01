import { AlertTriangle, ArrowRight, Car, CircleCheck, FileWarning, Gauge, OctagonAlert, Plus, Wrench } from "lucide-react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Badge, EmptyState, Notice } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate, formatMoney, formatNumber } from "@/i18n/format";
import { intlLocales } from "@/i18n/config";
import { EXPENSE_CATEGORIES, type ExpenseCategory, CATEGORY_COLORS } from "@/lib/chart-colors";
import { can, type DashboardAlert, type DashboardSummary } from "@/lib/types";
import { getAppContext, subscriptionIsActive } from "@/lib/context";
import { CostPerVehicleChart, MonthlyExpensesChart, RepairsChart, type MonthlyRow } from "./charts";

export async function generateMetadata() {
  return { title: (await getI18n()).t.dashboard.title };
}

function lastMonths(n: number): string[] {
  const out: string[] = [];
  const d = new Date();
  d.setDate(1);
  for (let i = n - 1; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}-01`);
  }
  return out;
}

export default async function DashboardPage() {
  const { t, locale } = await getI18n();
  const { supabase, org, role, profile, subscription } = await getAppContext();
  const months = lastMonths(12);

  const [summaryRes, alertsRes, monthlyRes, perVehicleRes, recentRes, repairsRes] = await Promise.all([
    supabase.rpc("dashboard_summary", { p_org: org.id }),
    supabase.rpc("dashboard_alerts", { p_org: org.id }),
    supabase.rpc("monthly_expenses", { p_org: org.id, p_months: 12 }),
    supabase.rpc("cost_per_vehicle", { p_org: org.id, p_limit: 8 }),
    supabase
      .from("maintenance_records")
      .select("id, kind, title, performed_at, cost, mileage, garage_name, vehicle:vehicles(id, plate, brand, model)")
      .eq("organization_id", org.id)
      .order("performed_at", { ascending: false })
      .limit(6),
    supabase.from("maintenance_records").select("performed_at").eq("organization_id", org.id).gte("performed_at", months[0]),
  ]);

  const loadError = [summaryRes, alertsRes, monthlyRes, perVehicleRes, recentRes, repairsRes].find((r) => r.error)?.error;
  if (loadError) console.error("[dashboard]", loadError.message);

  const s = (summaryRes.data ?? {}) as Partial<DashboardSummary>;
  const n = (v: unknown) => Number(v ?? 0);
  const alerts = (alertsRes.data ?? []) as DashboardAlert[];
  const currency = org.currency;
  const monthLabel = (iso: string) => new Intl.DateTimeFormat(intlLocales[locale], { month: "short" }).format(new Date(`${iso}T00:00:00`));

  const monthly: MonthlyRow[] = months.map((m) => ({ month: m, label: monthLabel(m) }));
  const breakdown = new Map<ExpenseCategory, number>();
  for (const row of (monthlyRes.data ?? []) as Array<{ month: string; category: ExpenseCategory; total: number }>) {
    const target = monthly.find((x) => x.month === row.month);
    if (target) target[row.category] = (target[row.category] ?? 0) + n(row.total);
    breakdown.set(row.category, (breakdown.get(row.category) ?? 0) + n(row.total));
  }
  const breakdownTotal = [...breakdown.values()].reduce((a, b) => a + b, 0);
  const hasExpenses = breakdownTotal > 0;

  const perVehicle = ((perVehicleRes.data ?? []) as Array<{ plate: string; label: string; total: number }>).map((r) => ({ ...r, total: n(r.total) }));
  const repairs = months.map((m) => ({ label: monthLabel(m), count: 0, month: m.slice(0, 7) }));
  for (const r of (repairsRes.data ?? []) as Array<{ performed_at: string }>) {
    const slot = repairs.find((x) => x.month === r.performed_at.slice(0, 7));
    if (slot) slot.count += 1;
  }
  const recent = (recentRes.data ?? []) as unknown as Array<{
    id: string; kind: keyof typeof t.maintenanceKinds; title: string | null; performed_at: string; cost: number | null; mileage: number | null; garage_name: string | null;
    vehicle: { id: string; plate: string; brand: string | null; model: string | null } | null;
  }>;

  const writer = can.writeFleet(role);
  const totalVehicles = n(s.vehicles_total);
  const active = subscriptionIsActive(subscription);

  const kpis = [
    { label: t.dashboard.kpis.vehiclesTotal, value: formatNumber(totalVehicles, locale), Icon: Car, tone: "text-navy-700 bg-navy-100" },
    { label: t.dashboard.kpis.vehiclesActive, value: formatNumber(n(s.vehicles_active), locale), Icon: CircleCheck, tone: "text-success-700 bg-success-100" },
    { label: t.dashboard.kpis.vehiclesImmobilized, value: formatNumber(n(s.vehicles_immobilized), locale), Icon: OctagonAlert, tone: n(s.vehicles_immobilized) ? "text-danger-700 bg-danger-100" : "text-mute bg-canvas" },
    { label: t.dashboard.kpis.maintenanceUpcoming, value: formatNumber(n(s.maintenance_upcoming), locale), Icon: Wrench, tone: n(s.maintenance_upcoming) ? "text-warning-700 bg-warning-100" : "text-mute bg-canvas", hint: t.dashboard.horizon },
    { label: t.dashboard.kpis.inspectionsUpcoming, value: formatNumber(n(s.inspections_upcoming), locale), Icon: Gauge, tone: n(s.inspections_upcoming) ? "text-warning-700 bg-warning-100" : "text-mute bg-canvas", hint: t.dashboard.horizon },
    { label: t.dashboard.kpis.documentsExpiring, value: formatNumber(n(s.documents_expiring), locale), Icon: FileWarning, tone: n(s.documents_expiring) ? "text-warning-700 bg-warning-100" : "text-mute bg-canvas", hint: t.dashboard.horizon },
    { label: t.dashboard.kpis.expensesMonth, value: formatMoney(n(s.expenses_month), currency, locale), Icon: null, tone: "" },
    { label: t.dashboard.kpis.maintenanceCostTotal, value: formatMoney(n(s.maintenance_cost_total), currency, locale), Icon: null, tone: "" },
  ];

  const alertLabel = (a: DashboardAlert) => {
    return (t.maintenanceKinds as Record<string, string>)[a.label] ?? a.label;
  };

  return (
    <>
      <PageHeader
        title={profile?.full_name ? fmt(t.dashboard.welcome, { name: profile.full_name.split(" ")[0] }) : t.dashboard.title}
        description={org.name}
        actions={writer ? <ButtonLink href="/vehicles/new"><Plus className="h-4 w-4" />{t.vehicles.add}</ButtonLink> : null}
      />

      {loadError ? <Notice tone="danger" className="mb-6">{t.errors.generic}</Notice> : null}
      {!active ? <Notice tone="warning" className="mb-6">{t.billing.trialExpired} <Link href="/billing" className="font-semibold underline">{t.nav.billing}</Link></Notice> : null}

      {totalVehicles === 0 && !loadError ? (
        <Card className="mb-6">
          <EmptyState icon={<Car className="h-5 w-5" />} title={t.dashboard.emptyTitle} body={t.dashboard.emptyBody}
            action={writer ? <ButtonLink href="/vehicles/new"><Plus className="h-4 w-4" />{t.dashboard.emptyCta}</ButtonLink> : null} />
        </Card>
      ) : null}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" aria-label={t.dashboard.title}>
        {kpis.map((k) => (
          <Card key={k.label} className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[13px] font-medium text-mute">{k.label}</p>
              {k.Icon ? <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] ${k.tone}`}><k.Icon className="h-4 w-4" aria-hidden /></span> : null}
            </div>
            <p className="tnum mt-2 text-[24px] font-bold tracking-tight text-navy-900 sm:text-[28px]">{k.value}</p>
            {k.hint ? <p className="mt-0.5 text-[12px] text-mute">{k.hint}</p> : null}
          </Card>
        ))}
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card>
          <CardHeader title={t.dashboard.alertsTitle} />
          {alerts.length === 0 ? (
            <p className="px-5 py-8 text-center text-[14px] text-mute">{t.dashboard.alertsEmpty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {alerts.slice(0, 8).map((a, i) => {
                const urgent = a.severity === "urgent";
                return (
                  <li key={i}>
                    <Link href={a.vehicle_id ? `/vehicles/${a.vehicle_id}` : "/vehicles"} className="flex items-center gap-3 px-5 py-3.5 hover:bg-canvas">
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${urgent ? "bg-danger-100 text-danger-700" : "bg-warning-100 text-warning-700"}`}>
                        {urgent ? <OctagonAlert className="h-4 w-4" aria-hidden /> : <AlertTriangle className="h-4 w-4" aria-hidden />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-ink">
                          {a.plate ? <span className="plate text-[12px]">{a.plate}</span> : null}
                          <span className="truncate">{t.dashboard.alertKinds[a.kind]}{a.kind !== "immobilized" && alertLabel(a) !== t.dashboard.alertKinds[a.kind] ? ` · ${alertLabel(a)}` : ""}</span>
                        </p>
                        <p className="mt-0.5 text-[13px] text-mute">
                          {a.due_date ? fmt(t.dashboard.dueOn, { date: formatDate(a.due_date, locale) }) : null}
                          {a.due_mileage != null ? `${a.due_date ? " · " : ""}${fmt(t.dashboard.dueAtKm, { km: formatNumber(a.due_mileage, locale), current: formatNumber(a.current_mileage ?? 0, locale) })}` : null}
                        </p>
                      </div>
                      {urgent ? <Badge tone="danger">{t.dashboard.overdue}</Badge> : null}
                      <ArrowRight className="h-4 w-4 shrink-0 text-mute" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title={t.dashboard.recentTitle} />
          {recent.length === 0 ? (
            <p className="px-5 py-8 text-center text-[14px] text-mute">{t.dashboard.recentEmpty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {recent.map((r) => (
                <li key={r.id}>
                  <Link href={r.vehicle ? `/vehicles/${r.vehicle.id}?tab=maintenance` : "/vehicles"} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-canvas">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold text-ink">{r.title || t.maintenanceKinds[r.kind]}</p>
                      <p className="truncate text-[12.5px] text-mute">{r.vehicle?.plate} · {formatDate(r.performed_at, locale)}</p>
                    </div>
                    {r.cost != null ? <span className="tnum shrink-0 text-[14px] font-semibold text-ink">{formatMoney(Number(r.cost), currency, locale)}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title={t.dashboard.charts.monthly} />
          <div className="p-5">
            {hasExpenses ? <MonthlyExpensesChart data={monthly} currency={currency} categoryLabels={t.expenseCategories} /> : <p className="py-10 text-center text-[14px] text-mute">{t.dashboard.charts.empty}</p>}
          </div>
        </Card>
        <Card>
          <CardHeader title={t.dashboard.charts.breakdown} />
          <div className="p-5">
            {hasExpenses ? (
              <ul className="flex flex-col gap-3.5">
                {EXPENSE_CATEGORIES.filter((c) => breakdown.get(c)).sort((a, b) => (breakdown.get(b) ?? 0) - (breakdown.get(a) ?? 0)).map((c) => {
                  const v = breakdown.get(c) ?? 0;
                  const pct = Math.round((v / breakdownTotal) * 100);
                  return (
                    <li key={c}>
                      <div className="mb-1 flex items-center justify-between gap-3 text-[13.5px]">
                        <span className="flex items-center gap-2 text-ink-soft"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: CATEGORY_COLORS[c] }} />{t.expenseCategories[c]}</span>
                        <span className="tnum font-semibold text-ink">{formatMoney(v, currency, locale)} <span className="font-normal text-mute">· {pct} %</span></span>
                      </div>
                      <div className="h-2 rounded-full bg-canvas"><div className="h-2 rounded-full" style={{ width: `${Math.max(pct, 2)}%`, background: CATEGORY_COLORS[c] }} /></div>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="py-10 text-center text-[14px] text-mute">{t.dashboard.charts.empty}</p>}
          </div>
        </Card>
        <Card>
          <CardHeader title={t.dashboard.charts.perVehicle} />
          <div className="p-5">
            {perVehicle.length ? <CostPerVehicleChart data={perVehicle} currency={currency} /> : <p className="py-10 text-center text-[14px] text-mute">{t.dashboard.charts.empty}</p>}
          </div>
        </Card>
        <Card>
          <CardHeader title={t.dashboard.charts.repairs} />
          <div className="p-5">
            {repairs.some((r) => r.count) ? <RepairsChart data={repairs} seriesLabel={t.dashboard.charts.repairsSeries} /> : <p className="py-10 text-center text-[14px] text-mute">{t.dashboard.charts.empty}</p>}
          </div>
        </Card>
      </div>
    </>
  );
}
