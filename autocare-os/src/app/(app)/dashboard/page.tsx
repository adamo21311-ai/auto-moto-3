import { redirect } from "next/navigation";
import { ArrowRight, Car, Check, ChevronRight, Plus, ScanLine } from "lucide-react";
import Link from "next/link";
import { HealthGauge } from "@/components/app/health-gauge";
import { VehicleStatusBadge, VehicleThumb } from "@/components/app/vehicle-bits";
import { Card } from "@/components/ui/card";
import { CountUp } from "@/components/ui/count-up";
import { Notice } from "@/components/ui/feedback";
import { InfoTip } from "@/components/ui/info-tip";
import { getI18n } from "@/i18n/server";
import { fmt, formatNumber } from "@/i18n/format";
import { getAppContext, subscriptionIsActive } from "@/lib/context";
import { PHOTO_BUCKET, signedUrls } from "@/lib/storage";
import { can, type DashboardAlert, type DashboardSummary, type Vehicle } from "@/lib/types";

export async function generateMetadata() {
  return { title: (await getI18n()).t.ui.home };
}

const EMOJI: Record<DashboardAlert["kind"], string> = { maintenance: "🛠️", inspection: "🔍", document: "📄", immobilized: "🛑" };

export default async function DashboardPage() {
  const { t, locale } = await getI18n();
  const { supabase, org, role, profile, subscription } = await getAppContext();
  if (role === "driver") redirect("/driver");
  const S = t.simple;

  const head = (table: string) => supabase.from(table).select("*", { count: "exact", head: true }).eq("organization_id", org.id);
  const [summaryRes, alertsRes, vehiclesRes, counts] = await Promise.all([
    supabase.rpc("dashboard_summary", { p_org: org.id }),
    supabase.rpc("dashboard_alerts", { p_org: org.id }),
    supabase.from("vehicles").select("id, plate, brand, model, fuel, status, mileage, photo_path, archived_at").eq("organization_id", org.id).is("archived_at", null).order("updated_at", { ascending: false }).limit(12),
    Promise.all([head("maintenance_records"), head("vehicle_documents"), head("organization_members"), head("scan_history")]).then((r) => r.map((x) => x.count ?? 0)),
  ]);
  const loadError = [summaryRes, alertsRes, vehiclesRes].find((r) => r.error)?.error;
  if (loadError) console.error("[dashboard]", loadError.message);
  const [workCount, docCount, memberCount, scanCount] = counts;

  const s = (summaryRes.data ?? {}) as Partial<DashboardSummary>;
  const n = (v: unknown) => Number(v ?? 0);
  const alerts = (alertsRes.data ?? []) as DashboardAlert[];
  const vehicles = (vehiclesRes.data ?? []) as Vehicle[];
  const photos = await signedUrls(supabase, PHOTO_BUCKET, vehicles.map((v) => v.photo_path));
  const total = n(s.vehicles_total);
  const down = n(s.vehicles_immobilized);
  const writer = can.writeFleet(role);
  const active = subscriptionIsActive(subscription);

  // Fleet health: 100 minus penalties for urgent / upcoming alerts and vehicles off the road.
  const urgent = alerts.filter((a) => a.severity === "urgent").length;
  const health = total ? Math.max(0, Math.min(100, Math.round(100 - urgent * 12 - (alerts.length - urgent) * 4 - (down / total) * 30))) : 0;
  const level = health >= 80 ? "excellent" : health >= 60 ? "good" : health >= 40 ? "watch" : "critical";
  const moodEmoji = { excellent: "😎", good: "🙂", watch: "😬", critical: "🚨" }[level];
  const status = !total ? S.statusEmpty : urgent ? fmt(S.statusUrgent, { count: urgent }) : alerts.length ? fmt(S.statusSoon, { count: alerts.length }) : S.statusClear;

  const steps = [
    { label: t.dashboard.emptyTitle, href: "/vehicles/new", done: total > 0 },
    { label: t.ui.start.scan, href: "/autoscan", done: scanCount > 0 },
    { label: t.ui.start.work, href: "/maintenance/new", done: workCount > 0 },
    { label: t.ui.start.doc, href: "/documents#upload", done: docCount > 0 },
    { label: t.ui.start.team, href: "/team", done: memberCount > 1 },
  ];
  const stepsDone = steps.filter((st) => st.done).length;

  // Plain-language to-do lines
  const today = new Date(new Date().toISOString().slice(0, 10)).getTime();
  const when = (a: DashboardAlert) => {
    if (a.due_date) {
      const days = Math.round((new Date(a.due_date).getTime() - today) / 86400000);
      return days < 0 ? fmt(S.late, { days: -days }) : days === 0 ? S.lateToday : fmt(S.inDays, { days });
    }
    if (a.due_mileage != null) return fmt(S.atKm, { km: formatNumber(a.due_mileage, locale) });
    return null;
  };
  const title = (a: DashboardAlert) => {
    if (a.kind === "immobilized") return S.down;
    if (a.kind === "inspection") return S.inspection;
    if (a.kind === "document") return fmt(S.document, { label: a.label });
    return fmt(S.work, { label: (t.maintenanceKinds as Record<string, string>)[a.label] ?? a.label });
  };
  const shown = alerts.slice(0, 5);

  return (
    <>
      {loadError ? <Notice tone="danger" className="mb-6">{t.errors.generic}</Notice> : null}
      {!active ? <Notice tone="warning" className="mb-6">{t.billing.trialExpired} <Link href="/billing" className="font-semibold underline">{t.nav.billing}</Link></Notice> : null}

      {/* 1. Hello + one sentence + fleet mood */}
      <section className="relative mb-6 overflow-hidden rounded-[28px] bg-[linear-gradient(120deg,#0a1a3f_0%,#1a2a78_55%,#4a2bb0_100%)] p-6 text-white shadow-[0_24px_60px_-30px_rgb(31_92_255/0.8)] sm:p-8">
        <div className="pointer-events-none absolute -end-20 -top-24 h-72 w-72 rounded-full bg-[#3d74ff] opacity-30 blur-3xl float" aria-hidden />
        <div className="pointer-events-none absolute -bottom-28 start-1/3 h-64 w-64 rounded-full bg-[#b14cf0] opacity-25 blur-3xl float [animation-delay:-3s]" aria-hidden />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <h1 className="text-[30px] font-bold tracking-tight sm:text-[40px]">
              {profile?.full_name ? fmt(S.hello, { name: profile.full_name.split(" ")[0] }) : t.ui.home}
            </h1>
            <p className="mt-2 text-[17px] text-[#c9d4f5]">{status}</p>
            {writer ? (
              <div className="mt-5 flex flex-wrap gap-2">
                <Link href="/autoscan" className="press inline-flex h-12 items-center gap-2 rounded-[14px] bg-white px-5 text-[15px] font-semibold text-[#0a1a3f] shadow-lg transition hover:scale-[1.02]"><ScanLine className="h-5 w-5 text-[#1f5cff]" />{t.ui.scan}</Link>
                <Link href="/vehicles/new" className="press inline-flex h-12 items-center gap-2 rounded-[14px] border border-white/20 bg-white/10 px-5 text-[15px] font-semibold text-white backdrop-blur transition hover:bg-white/20"><Plus className="h-5 w-5" />{t.vehicles.add}</Link>
              </div>
            ) : null}
          </div>
          {total > 0 ? (
            <div className="flex items-center gap-4 rounded-[22px] border border-white/15 bg-white/[0.07] p-4 pe-5 backdrop-blur">
              <HealthGauge value={health} label={S.mood[level]} />
              <div className="max-w-[170px]">
                <p className="text-[34px] leading-none" aria-hidden>{moodEmoji}</p>
                <p className="mt-2 flex items-center gap-1 text-[15px] font-semibold">{t.ui.health.title}<InfoTip text={S.healthHelp} tone="dark" /></p>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* 2. Getting started — only for new accounts */}
      {stepsDone < steps.length ? (
        <Card className="mb-6 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[17px] font-bold text-navy-900">{t.ui.start.title} 🚀</p>
            <span className="text-[13px] font-semibold text-mute">{fmt(t.ui.start.progress, { done: stepsDone, total: steps.length })}</span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-canvas"><div className="h-full origin-left rounded-full bg-brand animate-[grow_0.9s_cubic-bezier(0.2,0.7,0.2,1)_both]" style={{ width: `${(stepsDone / steps.length) * 100}%` }} /></div>
          <ol className="stagger mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
            {steps.map((st) => (
              <li key={st.href}>
                <Link href={st.href} className={`lift flex h-full items-start gap-2.5 rounded-[14px] border p-3 text-[14px] font-semibold ${st.done ? "border-transparent bg-success-100 text-success-700" : "border-line bg-surface text-ink"}`}>
                  <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${st.done ? "bg-success-600 text-white" : "border-2 border-line-strong"}`}>{st.done ? <Check className="h-3 w-3" /> : null}</span>
                  {st.label}
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* 3. To do, in plain words */}
        <section>
          <h2 className="mb-3 flex items-center gap-1.5 text-[20px] font-bold text-navy-900">{S.todoTitle}{alerts.length ? <span className="rounded-full bg-brand px-2.5 py-0.5 text-[13px] text-white">{alerts.length}</span> : null}<InfoTip text={S.todoHelp} /></h2>
          {shown.length === 0 ? (
            <Card className="p-8 text-center text-[15px] text-mute">{total ? S.todoEmpty : S.statusEmpty}</Card>
          ) : (
            <ul className="stagger flex flex-col gap-2.5">
              {shown.map((a, i) => {
                const late = a.severity === "urgent";
                const w = when(a);
                return (
                  <li key={i}>
                    <Link href={a.vehicle_id ? `/vehicles/${a.vehicle_id}?tab=logbook` : "/documents"} className={`lift group flex items-center gap-4 rounded-[18px] border bg-surface p-4 ${late ? "border-danger-100" : "border-line/80"}`}>
                      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] text-[24px] ${late ? "bg-danger-100" : "bg-warning-100"}`} aria-hidden>{EMOJI[a.kind]}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15.5px] font-semibold text-ink">{title(a)}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13.5px] text-mute">
                          {a.plate ? <span className="plate text-[11.5px]">{a.plate}</span> : null}
                          {w ? <span className={late ? "font-semibold text-danger-700" : ""}>{w}</span> : null}
                        </p>
                      </div>
                      <span className="hidden items-center gap-1 text-[14px] font-semibold text-electric-600 sm:inline-flex">{S.see}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></span>
                      <ChevronRight className="h-5 w-5 text-mute sm:hidden" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {alerts.length > shown.length ? <Link href="/notifications" className="mt-3 inline-block text-[14px] font-semibold text-electric-600 hover:underline">{fmt(S.todoMore, { count: alerts.length - shown.length })}</Link> : null}
        </section>

        {/* 4. Two numbers only */}
        <aside className="grid grid-cols-2 gap-3 self-start xl:grid-cols-1">
          <Card interactive className="p-5">
            <p className="text-[13.5px] font-medium text-mute">{S.spentMonth}</p>
            <p className="mt-2 text-[30px] font-bold tracking-tight text-navy-900"><CountUp value={n(s.expenses_month)} currency={org.currency} /></p>
            <Link href="/expenses" className="mt-1 inline-flex items-center gap-1 text-[13px] font-semibold text-electric-600 hover:underline">{t.expenses.title}<ArrowRight className="h-3.5 w-3.5" /></Link>
          </Card>
          <Card interactive className="p-5">
            <p className="text-[13.5px] font-medium text-mute">{S.vehiclesCount}</p>
            <p className="mt-2 text-[30px] font-bold tracking-tight text-navy-900"><CountUp value={total} /></p>
            <p className="mt-1 text-[13px] text-mute">{fmt(t.ui.fleetSplit, { active: n(s.vehicles_active), down })}</p>
          </Card>
        </aside>
      </div>

      {/* 5. Vehicles — swipe */}
      {vehicles.length ? (
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-1.5 text-[20px] font-bold text-navy-900">{S.myVehicles}<InfoTip text={S.myVehiclesHelp} /></h2>
            <Link href="/vehicles" className="inline-flex items-center gap-1 text-[14px] font-semibold text-electric-600 hover:underline">{S.seeAll}<ArrowRight className="h-4 w-4" /></Link>
          </div>
          <ul className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 [scrollbar-width:thin] sm:-mx-0 sm:px-0">
            {vehicles.map((v) => (
              <li key={v.id} className="w-[240px] shrink-0 snap-start">
                <Link href={`/vehicles/${v.id}`} className="lift group block overflow-hidden rounded-[20px] border border-line/80 bg-surface">
                  <div className="relative">
                    <VehicleThumb url={v.photo_path ? photos[v.photo_path] : null} model={v.model} fuel={v.fuel} className="aspect-[16/10] w-full rounded-none ring-0 transition-transform duration-500 group-hover:scale-[1.04]" />
                    <div className="absolute start-3 top-3"><VehicleStatusBadge status={v.status} t={t} /></div>
                  </div>
                  <div className="p-4">
                    <span className="plate text-[12px]">{v.plate}</span>
                    <p className="mt-2 truncate text-[15.5px] font-bold text-navy-900">{[v.brand, v.model].filter(Boolean).join(" ") || t.common.notSet}</p>
                    {v.mileage != null ? <p className="text-[13px] text-mute">{formatNumber(v.mileage, locale)} {t.common.km}</p> : null}
                  </div>
                </Link>
              </li>
            ))}
            {writer ? (
              <li className="w-[200px] shrink-0 snap-start">
                <Link href="/vehicles/new" className="lift flex h-full min-h-[220px] flex-col items-center justify-center gap-3 rounded-[20px] border-2 border-dashed border-line-strong text-mute hover:border-electric-600 hover:text-electric-600">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-electric-50 text-electric-600"><Car className="h-6 w-6" /></span>
                  <span className="text-[14px] font-semibold">{t.vehicles.add}</span>
                </Link>
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}
    </>
  );
}
