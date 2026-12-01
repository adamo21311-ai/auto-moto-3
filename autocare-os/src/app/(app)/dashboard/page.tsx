import { AlertTriangle, ArrowRight, Car, CircleCheck, FileWarning, Gauge, OctagonAlert, Plus, Wallet, Wrench } from "lucide-react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Badge, EmptyState, Notice } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate, formatMoney, formatNumber } from "@/i18n/format";
import { intlLocales } from "@/i18n/config";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/chart-colors";
import { can, type DashboardAlert, type DashboardSummary } from "@/lib/types";
import { getAppContext, subscriptionIsActive } from "@/lib/context";
import { CountUp } from "@/components/ui/count-up";
import { ExpenseAnalysis, type MonthlyRow } from "./charts";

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
  const down = n(s.vehicles_immobilized);
  const due = { maintenance: n(s.maintenance_upcoming), inspections: n(s.inspections_upcoming), documents: n(s.documents_expiring) };
  const dueTotal = due.maintenance + due.inspections + due.documents;
  const breakdownRows = EXPENSE_CATEGORIES.filter((c) => breakdown.get(c))
    .map((c) => ({ category: c, total: breakdown.get(c) ?? 0, pct: Math.round(((breakdown.get(c) ?? 0) / (breakdownTotal || 1)) * 100) }))
    .sort((a, b) => b.total - a.total);

  const alertLabel = (a: DashboardAlert) => (t.maintenanceKinds as Record<string, string>)[a.label] ?? a.label;

  return (
    <>
      <PageHeader
        title={profile?.full_name ? <>{fmt(t.dashboard.welcome, { name: "" }).trim()} <span className="text-brand">{profile.full_name.split(" ")[0]}</span></> : t.dashboard.title}
        description={org.name}
        actions={writer ? <ButtonLink href="/vehicles/new"><Plus className="h-4 w-4" />{t.vehicles.add}</ButtonLink> : null}
      />

      {loadError ? <Notice tone="danger" className="mb-6">{t.errors.generic}</Notice> : null}
      {!active ? <Notice tone="warning" className="mb-6">{t.billing.trialExpired} <Link href="/billing" className="font-semibold underline">{t.nav.billing}</Link></Notice> : null}

      {totalVehicles === 0 && !loadError ? (
        <Card className="mb-6 overflow-hidden">
          <div className="relative">
            <div className="pointer-events-none absolute -end-16 -top-16 h-56 w-56 rounded-full bg-brand opacity-10 blur-2xl float" aria-hidden />
            <EmptyState icon={<Car className="h-5 w-5" />} title={t.dashboard.emptyTitle} body={t.dashboard.emptyBody}
              action={writer ? <ButtonLink href="/vehicles/new"><Plus className="h-4 w-4" />{t.dashboard.emptyCta}</ButtonLink> : null} />
          </div>
        </Card>
      ) : null}

      <section className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-label={t.dashboard.title}>
        {/* Fleet */}
        <Link href="/vehicles" className="lift relative overflow-hidden rounded-[var(--radius-card)] bg-[linear-gradient(135deg,#0a1a3f_0%,#1c2f7a_100%)] p-4 sm:p-5 text-white shadow-[var(--shadow-card)]">
          <div className="pointer-events-none absolute -end-8 -top-8 h-32 w-32 rounded-full bg-[#3d74ff] opacity-30 blur-2xl" aria-hidden />
          <div className="flex items-center justify-between">
            <p className="text-[13.5px] font-medium text-navy-300">{t.dashboard.kpis.vehiclesTotal}</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-white/10"><Car className="h-4.5 w-4.5" aria-hidden /></span>
          </div>
          <p className="mt-3 text-[28px] font-bold leading-none tracking-tight sm:text-[36px]"><CountUp value={totalVehicles} /></p>
          <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-white/10" aria-hidden>
            <div className="h-full bg-[#22c55e]" style={{ width: `${totalVehicles ? (n(s.vehicles_active) / totalVehicles) * 100 : 0}%` }} />
            <div className="h-full bg-[#f43f5e]" style={{ width: `${totalVehicles ? (down / totalVehicles) * 100 : 0}%` }} />
          </div>
          <p className="mt-2 text-[12.5px] text-navy-300">{fmt(t.ui.fleetSplit, { active: n(s.vehicles_active), down })}</p>
        </Link>
        {/* Coming up */}
        <Card interactive className="p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-[13.5px] font-medium text-mute">{t.ui.toDo}</p>
            <span className={`flex h-9 w-9 items-center justify-center rounded-[10px] ${dueTotal ? "bg-warning-100 text-warning-700" : "bg-success-100 text-success-700"}`}>
              {dueTotal ? <AlertTriangle className="h-4.5 w-4.5" aria-hidden /> : <CircleCheck className="h-4.5 w-4.5" aria-hidden />}
            </span>
          </div>
          <p className="mt-3 text-[28px] font-bold leading-none tracking-tight sm:text-[36px] text-navy-900"><CountUp value={dueTotal} /></p>
          {dueTotal ? (
            <div className="mt-3 hidden flex-wrap gap-1.5 sm:flex">
              {due.maintenance ? <Badge tone="warning"><Wrench className="h-3 w-3" />{fmt(t.ui.chipMaintenance, { count: due.maintenance })}</Badge> : null}
              {due.inspections ? <Badge tone="warning"><Gauge className="h-3 w-3" />{fmt(t.ui.chipInspections, { count: due.inspections })}</Badge> : null}
              {due.documents ? <Badge tone="warning"><FileWarning className="h-3 w-3" />{fmt(t.ui.chipDocuments, { count: due.documents })}</Badge> : null}
            </div>
          ) : <p className="mt-3 text-[13px] font-medium text-success-700">{t.ui.allClear}</p>}
          <p className="mt-2 text-[12px] text-mute">{t.ui.toDoHint}</p>
        </Card>
        {/* Spending this month */}
        <Card interactive className="p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-[13.5px] font-medium text-mute">{t.dashboard.kpis.expensesMonth}</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-violet-100 text-violet-600"><Wallet className="h-4.5 w-4.5" aria-hidden /></span>
          </div>
          <p className="mt-3 text-[22px] font-bold leading-none tracking-tight sm:text-[32px] text-navy-900"><CountUp value={n(s.expenses_month)} currency={currency} /></p>
          <Sparkline values={monthly.map((m) => EXPENSE_CATEGORIES.reduce((sum, c) => sum + (m[c] ?? 0), 0))} />
        </Card>
        {/* Maintenance total */}
        <Card interactive className="p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-[13.5px] font-medium text-mute">{t.dashboard.kpis.maintenanceCostTotal}</p>
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-cyan-100 text-cyan-600"><Wrench className="h-4.5 w-4.5" aria-hidden /></span>
          </div>
          <p className="mt-3 text-[22px] font-bold leading-none tracking-tight sm:text-[32px] text-navy-900"><CountUp value={n(s.maintenance_cost_total)} currency={currency} /></p>
          <p className="mt-4 text-[12.5px] text-mute">{fmt(t.vehicles.tabRecords, { count: repairs.reduce((a, r) => a + r.count, 0) })} · {t.expenses.periods["12m"].toLowerCase()}</p>
        </Card>
      </section>

      <div className="stagger mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card>
          <CardHeader title={<span className="inline-flex items-center gap-2">{t.dashboard.alertsTitle}{alerts.length ? <span className="rounded-full bg-danger-100 px-2 py-0.5 text-[12px] font-bold text-danger-700">{alerts.length}</span> : null}</span>} />
          {alerts.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-success-100 text-success-700"><CircleCheck className="h-5 w-5" /></span>
              <p className="text-[14px] text-mute">{t.dashboard.alertsEmpty}</p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {alerts.slice(0, 8).map((a, i) => {
                const urgent = a.severity === "urgent";
                return (
                  <li key={i}>
                    <Link href={a.vehicle_id ? `/vehicles/${a.vehicle_id}` : "/vehicles"} className="group flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-electric-50/50">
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
                      <ArrowRight className="h-4 w-4 shrink-0 text-mute transition-transform group-hover:translate-x-1" aria-hidden />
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
            <ol className="relative px-5 py-3">
              <span className="absolute inset-y-5 start-[29px] w-px bg-line" aria-hidden />
              {recent.map((r) => (
                <li key={r.id}>
                  <Link href={r.vehicle ? `/vehicles/${r.vehicle.id}?tab=maintenance` : "/vehicles"} className="group relative flex items-start gap-3 rounded-[12px] py-2.5 ps-0 pe-1 transition-colors hover:bg-canvas">
                    <span className={`relative z-[1] mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-4 ring-surface ${r.kind === "repair" ? "bg-rose-600" : "bg-brand"}`} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-semibold text-ink">{r.title || t.maintenanceKinds[r.kind]}</p>
                      <p className="truncate text-[12.5px] text-mute">{r.vehicle?.plate} · {formatDate(r.performed_at, locale)}</p>
                    </div>
                    {r.cost != null ? <span className="tnum shrink-0 pt-0.5 text-[14px] font-semibold text-ink">{formatMoney(Number(r.cost), currency, locale)}</span> : null}
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <div className="mt-6">
        <ExpenseAnalysis
          monthly={monthly}
          breakdown={breakdownRows}
          perVehicle={perVehicle}
          repairs={repairs}
          currency={currency}
          categoryLabels={t.expenseCategories}
          labels={{ title: t.ui.analysisTitle, views: t.ui.views, repairsSeries: t.dashboard.charts.repairsSeries }}
          empty={t.dashboard.charts.empty}
        />
      </div>
    </>
  );
}

/** Tiny 12-month trend line under the monthly spending figure. */
function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${(i / Math.max(values.length - 1, 1)) * 100},${28 - (v / max) * 26}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="mt-3 h-9 w-full" aria-hidden>
      <defs>
        <linearGradient id="spark" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#6a4ce2" stopOpacity="0.25" /><stop offset="100%" stopColor="#6a4ce2" stopOpacity="0" /></linearGradient>
      </defs>
      <polygon points={`0,30 ${pts} 100,30`} fill="url(#spark)" />
      <polyline points={pts} fill="none" stroke="#6a4ce2" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
