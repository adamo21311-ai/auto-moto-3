import { SubNav } from "@/components/app/sub-nav";
import { Pencil, Plus, ReceiptText } from "lucide-react";
import Link from "next/link";
import { CostPerVehicleChart, MonthlyExpensesChart, type MonthlyRow } from "@/app/(app)/dashboard/charts";
import { Upsell } from "@/components/app/feature-gate";
import { Flash } from "@/components/app/flash";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { Select } from "@/components/ui/form";
import { intlLocales } from "@/i18n/config";
import { ExportButtons } from "@/components/app/export-buttons";
import { getI18n } from "@/i18n/server";
import { formatDate, formatMoney, formatNumber } from "@/i18n/format";
import type { ExpenseCategory } from "@/lib/chart-colors";
import { getAppContext } from "@/lib/context";
import { hasFeature } from "@/lib/features";
import { vehicleOptions } from "@/lib/fleet";
import { can } from "@/lib/types";
import { EXPENSE_CATEGORY_VALUES } from "@/lib/validation";

export async function generateMetadata() {
  return { title: (await getI18n()).t.expenses.title };
}

const PERIODS = ["3m", "12m", "ytd", "all"] as const;
type Period = (typeof PERIODS)[number];

function periodStart(p: Period): string | null {
  const d = new Date();
  if (p === "all") return null;
  if (p === "ytd") return `${d.getFullYear()}-01-01`;
  const months = p === "3m" ? 2 : 11;
  const start = new Date(d.getFullYear(), d.getMonth() - months, 1);
  return `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-01`;
}

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ period?: string; vehicle?: string; category?: string; saved?: string }> }) {
  const sp = await searchParams;
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  const e = t.expenses;
  const period: Period = PERIODS.includes(sp.period as Period) ? (sp.period as Period) : "12m";
  const vehicles = await vehicleOptions(ctx);
  const vehicleId = vehicles.some((v) => v.id === sp.vehicle) ? sp.vehicle! : null;
  const category = (EXPENSE_CATEGORY_VALUES as readonly string[]).includes(sp.category ?? "") ? (sp.category as ExpenseCategory) : null;
  const from = periodStart(period);

  let q = ctx.supabase
    .from("expenses")
    .select("id, vehicle_id, category, amount, currency, spent_at, description, maintenance_record_id, vehicle:vehicles(plate, brand, model)")
    .eq("organization_id", ctx.org.id)
    .order("spent_at", { ascending: false })
    .limit(5000);
  if (from) q = q.gte("spent_at", from);
  if (vehicleId) q = q.eq("vehicle_id", vehicleId);
  if (category) q = q.eq("category", category);
  const { data, error } = await q;
  if (error) console.error("[expenses]", error.message);
  const rows = (data ?? []) as unknown as Array<{ id: string; vehicle_id: string | null; category: ExpenseCategory; amount: number; currency: string; spent_at: string; description: string | null; maintenance_record_id: string | null; vehicle: { plate: string; brand: string | null; model: string | null } | null }>;

  const cur = ctx.org.currency;
  const total = rows.reduce((s, r) => s + Number(r.amount), 0);
  const monthKeys = new Set(rows.map((r) => r.spent_at.slice(0, 7)));
  const monthsInPeriod = from ? Math.max(1, Math.round((Date.now() - new Date(from).getTime()) / (30.44 * 86400000))) : Math.max(1, monthKeys.size);
  const perVehicleMap = new Map<string, { plate: string; label: string; total: number }>();
  for (const r of rows) {
    if (!r.vehicle_id || !r.vehicle) continue;
    const cur2 = perVehicleMap.get(r.vehicle_id) ?? { plate: r.vehicle.plate, label: [r.vehicle.brand, r.vehicle.model].filter(Boolean).join(" "), total: 0 };
    cur2.total += Number(r.amount);
    perVehicleMap.set(r.vehicle_id, cur2);
  }
  const perVehicle = [...perVehicleMap.values()].sort((a, b) => b.total - a.total);

  // Cost per km: distance between the lowest and highest odometer readings recorded in the period
  // (maintenance, driver reports, current mileage). Shown only with two different readings — never estimated.
  const ids = [...perVehicleMap.keys()];
  const [{ data: mReadings }, { data: rReadings }, { data: vReadings }] = ids.length ? await Promise.all([
    (() => { let m = ctx.supabase.from("maintenance_records").select("vehicle_id, mileage").in("vehicle_id", ids).not("mileage", "is", null); if (from) m = m.gte("performed_at", from); return m; })(),
    (() => { let r = ctx.supabase.from("vehicle_reports").select("vehicle_id, mileage").in("vehicle_id", ids).not("mileage", "is", null); if (from) r = r.gte("created_at", from); return r; })(),
    (() => { let v = ctx.supabase.from("vehicles").select("id, mileage, mileage_updated_at").in("id", ids).not("mileage", "is", null); if (from) v = v.gte("mileage_updated_at", from); return v; })(),
  ]) : [{ data: [] }, { data: [] }, { data: [] }];
  const readings = new Map<string, number[]>();
  const addReading = (id: string, km: number | null) => { if (km != null) readings.set(id, [...(readings.get(id) ?? []), Number(km)]); };
  for (const r of (mReadings ?? []) as Array<{ vehicle_id: string; mileage: number }>) addReading(r.vehicle_id, r.mileage);
  for (const r of (rReadings ?? []) as Array<{ vehicle_id: string; mileage: number }>) addReading(r.vehicle_id, r.mileage);
  for (const r of (vReadings ?? []) as Array<{ id: string; mileage: number }>) addReading(r.id, r.mileage);
  const comparison = [...perVehicleMap.entries()].map(([id, v]) => {
    const list = readings.get(id) ?? [];
    const km = list.length >= 2 ? Math.max(...list) - Math.min(...list) : 0;
    return { id, ...v, km: km > 0 ? km : null, perKm: km > 0 ? v.total / km : null };
  }).sort((a, b) => b.total - a.total);
  const vehicleTotal = perVehicle.reduce((s, v) => s + v.total, 0);
  const avgPerVehicle = vehicles.length ? vehicleTotal / vehicles.length : 0;

  const monthFmt = new Intl.DateTimeFormat(intlLocales[locale], { month: "short", year: "2-digit" });
  const monthly = new Map<string, MonthlyRow>();
  for (const r of [...rows].reverse()) {
    const key = r.spent_at.slice(0, 7);
    const row = monthly.get(key) ?? ({ month: key, label: monthFmt.format(new Date(`${key}-01T00:00:00`)) } as MonthlyRow);
    row[r.category] = (row[r.category] ?? 0) + Number(r.amount);
    monthly.set(key, row);
  }
  const annual = new Map<string, number>();
  for (const r of rows) annual.set(r.spent_at.slice(0, 4), (annual.get(r.spent_at.slice(0, 4)) ?? 0) + Number(r.amount));

  const writer = can.writeFleet(ctx.role);
  const stats = hasFeature(ctx.subscription, "statistics");
  const exportsOn = hasFeature(ctx.subscription, "exports");
  const qs = new URLSearchParams({ period, ...(vehicleId ? { vehicle: vehicleId } : {}), ...(category ? { category } : {}) }).toString();

  return (
    <>
      <PageHeader sub={<SubNav group="logbook" />}
        title={e.title}
        description={t.simple.pageHelp.expenses}
        actions={
          <>
            {exportsOn ? <ExportButtons href={`/api/export/expenses?${qs}`} t={t} /> : null}
            {writer ? <ButtonLink href="/expenses/new"><Plus className="h-4 w-4" />{e.add}</ButtonLink> : null}
          </>
        }
      />
      <Flash saved={sp.saved} t={t} />
      <form className="mb-4 flex flex-col gap-2 sm:flex-row" role="search">
        <Select name="period" defaultValue={period} className="sm:w-52" aria-label={e.period}>
          {PERIODS.map((p) => <option key={p} value={p}>{e.periods[p]}</option>)}
        </Select>
        <Select name="vehicle" defaultValue={vehicleId ?? ""} className="sm:w-60" aria-label={e.fields.vehicle}>
          <option value="">{t.maintenance.allVehicles}</option>
          {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}{v.label ? ` — ${v.label}` : ""}</option>)}
        </Select>
        <Select name="category" defaultValue={category ?? ""} className="sm:w-52" aria-label={e.fields.category}>
          <option value="">{e.allCategories}</option>
          {EXPENSE_CATEGORY_VALUES.map((c) => <option key={c} value={c}>{t.expenseCategories[c]}</option>)}
        </Select>
        <Button type="submit" variant="secondary">{t.common.search}</Button>
      </form>

      <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: e.stats.total, value: formatMoney(total, cur, locale) },
          { label: e.stats.monthAvg, value: formatMoney(total / monthsInPeriod, cur, locale) },
          { label: e.stats.perVehicle, value: formatMoney(avgPerVehicle, cur, locale) },
          { label: e.stats.count, value: formatNumber(rows.length, locale) },
        ].map((k) => (
          <Card key={k.label} className="p-4 sm:p-5">
            <p className="text-[13px] font-medium text-mute">{k.label}</p>
            <p className="tnum mt-2 text-[22px] font-bold tracking-tight text-navy-900 sm:text-[26px]">{k.value}</p>
          </Card>
        ))}
      </section>

      {stats ? (
        rows.length ? (
          <div className="mb-6 grid gap-6 xl:grid-cols-2">
            <Card><CardHeader title={e.monthly} /><div className="p-5"><MonthlyExpensesChart data={[...monthly.values()]} currency={cur} categoryLabels={t.expenseCategories} /></div></Card>
            <Card><CardHeader title={e.byVehicle} /><div className="p-5">{perVehicle.length ? <CostPerVehicleChart data={perVehicle.slice(0, 12)} currency={cur} /> : <p className="py-8 text-center text-[14px] text-mute">{t.dashboard.charts.empty}</p>}</div></Card>
            <Card className="xl:col-span-2">
              <CardHeader title={t.xFinance.compareTitle} description={t.xFinance.compareHelp} />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-[14px]">
                  <thead>
                    <tr className="border-b border-line text-[12.5px] text-mute">
                      <th className="px-5 py-2.5 text-start font-semibold">{t.xFinance.vehicle}</th>
                      <th className="px-3 py-2.5 text-end font-semibold">{t.xFinance.total}</th>
                      <th className="px-3 py-2.5 text-end font-semibold">{t.xFinance.share}</th>
                      <th className="px-3 py-2.5 text-end font-semibold">{t.xFinance.km}</th>
                      <th className="px-5 py-2.5 text-end font-semibold">{t.xFinance.perKm}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {comparison.map((c) => (
                      <tr key={c.id}>
                        <td className="px-5 py-2.5"><Link href={`/vehicles/${c.id}?tab=logbook`} className="inline-flex items-center gap-2 hover:underline"><span className="plate text-[11px]">{c.plate}</span><span className="text-ink-soft">{c.label}</span></Link></td>
                        <td className="tnum px-3 py-2.5 text-end font-semibold">{formatMoney(c.total, cur, locale)}</td>
                        <td className="tnum px-3 py-2.5 text-end text-mute">{vehicleTotal ? Math.round((c.total / vehicleTotal) * 100) : 0} %</td>
                        <td className="tnum px-3 py-2.5 text-end">{c.km != null ? `${formatNumber(c.km, locale)} km` : "—"}</td>
                        <td className="tnum px-5 py-2.5 text-end font-semibold">{c.perKm != null ? `${formatMoney(c.perKm, cur, locale, c.perKm < 1 ? 3 : 2)}` : <span className="text-[12.5px] font-normal text-mute">{t.xFinance.unknown}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card className="xl:col-span-2">
              <CardHeader title={e.annual} />
              <ul className="divide-y divide-line">
                {[...annual.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([year, sum]) => (
                  <li key={year} className="flex justify-between px-5 py-3 text-[14px]"><span className="font-semibold text-ink">{year}</span><span className="tnum font-semibold">{formatMoney(sum, cur, locale)}</span></li>
                ))}
              </ul>
            </Card>
          </div>
        ) : null
      ) : (
        <Card className="mb-6 p-4"><Upsell feature="statistics" t={t} compact /></Card>
      )}

      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={<ReceiptText className="h-5 w-5" />} title={e.empty} action={writer ? <ButtonLink href="/expenses/new"><Plus className="h-4 w-4" />{e.add}</ButtonLink> : null} />
        ) : (
          <ul className="divide-y divide-line">
            {rows.slice(0, 300).map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-ink">
                    {r.vehicle ? <Link href={`/vehicles/${r.vehicle_id}`} className="plate text-[12px]">{r.vehicle.plate}</Link> : <Badge>{e.noVehicle}</Badge>}
                    {t.expenseCategories[r.category]}
                  </p>
                  <p className="truncate text-[12.5px] text-mute">{[formatDate(r.spent_at, locale), r.description].filter(Boolean).join(" · ")}</p>
                </div>
                <span className="tnum shrink-0 text-[14.5px] font-semibold">{formatMoney(Number(r.amount), r.currency, locale)}</span>
                {writer ? (
                  <Link href={r.maintenance_record_id ? `/maintenance/${r.maintenance_record_id}/edit` : `/expenses/${r.id}/edit`} title={r.maintenance_record_id ? e.linked : t.common.edit}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-mute hover:bg-canvas hover:text-ink" aria-label={t.common.edit}>
                    <Pencil className="h-4 w-4" />
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
