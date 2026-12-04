import { SubNav } from "@/components/app/sub-nav";
import { Bot, Trash2 } from "lucide-react";
import Link from "next/link";
import { Upsell } from "@/components/app/feature-gate";
import { Flash } from "@/components/app/flash";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/client";
import { Badge, EmptyState, Notice } from "@/components/ui/feedback";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate, formatMoney } from "@/i18n/format";
import { cn } from "@/lib/cn";
import { getAppContext, type AppContext } from "@/lib/context";
import { hasFeature } from "@/lib/features";
import { vehicleOptions } from "@/lib/fleet";
import { aiProvider, type InvoiceExtraction, type ReportContent } from "@/lib/providers/ai";
import { normalizePlate } from "@/lib/providers/plate";
import { can } from "@/lib/types";
import { createMaintenance } from "../maintenance/actions";
import { MaintenanceForm } from "../maintenance/maintenance-form";
import { deleteReport } from "./actions";
import { AskFleet, GenerateReportButton, InvoiceUpload } from "./client";

export async function generateMetadata() {
  return { title: (await getI18n()).t.assistant.title };
}

const TABS = ["invoices", "ask", "analysis"] as const; // reports live under "analysis" (old ?tab=reports links still work)
type Tab = (typeof TABS)[number];

interface Insights {
  last3: number; prev3: number; increase_pct: number | null; avg_per_vehicle: number | null;
  costly_vehicles: Array<{ vehicle_id: string; plate: string; label: string; total: number; ratio: number }>;
  repeated_repairs: Array<{ vehicle_id: string; plate: string; kind: keyof Dictionary["maintenanceKinds"]; occurrences: number; total: number }>;
  frequent_immobilizations: Array<{ vehicle_id: string; plate: string; occurrences: number }>;
}

async function InvoiceReview({ ctx, t, docId, failed }: { ctx: AppContext; t: Dictionary; docId: string; failed: boolean }) {
  const a = t.assistant.invoice;
  const { data: doc } = await ctx.supabase.from("vehicle_documents").select("id, title, extracted_data, extraction_provider").eq("id", docId).eq("organization_id", ctx.org.id).maybeSingle();
  if (!doc) return <Notice tone="danger">{t.errors.notFound}</Notice>;
  const x = (doc.extracted_data ?? null) as (InvoiceExtraction & { demo?: boolean }) | null;
  const vehicles = await vehicleOptions(ctx);
  const plateKey = x?.plate ? normalizePlate(x.plate) : null;
  const match = plateKey ? vehicles.find((v) => normalizePlate(v.plate) === plateKey) : undefined;
  return (
    <MaintenanceForm
      action={createMaintenance}
      vehicles={vehicles}
      invoiceDocumentId={doc.id}
      hideInvoice
      cancelHref="/assistant"
      submitLabel={a.save}
      defaults={x ? { vehicle_id: match?.id, kind: x.kind, description: x.description, performed_at: x.date, mileage: x.mileage, cost: x.total_amount, garage_name: x.garage_name } : undefined}
      banner={
        <div className="flex flex-col gap-3">
          {failed || !x ? <Notice tone="warning">{a.failed}</Notice> : <Notice tone="info">{a.review}</Notice>}
          {x?.demo ? <Notice tone="warning">{t.assistant.demoMode}</Notice> : null}
          {x && !x.is_vehicle_invoice ? <Notice tone="warning">{a.notInvoice}</Notice> : null}
          {x ? <p className="text-[13.5px] text-ink-soft">{x.plate ? fmt(match ? a.suggested : a.noMatch, { plate: x.plate }) : a.noPlate}</p> : null}
        </div>
      }
    />
  );
}

function Analysis({ insights, t, locale, currency }: { insights: Insights; t: Dictionary; locale: Locale; currency: string }) {
  const an = t.assistant.analysis;
  const money = (n: number) => formatMoney(Number(n), currency, locale);
  const trend = insights.prev3 > 0 && insights.increase_pct != null
    ? Math.abs(insights.increase_pct) < 5 ? an.stable : fmt(insights.increase_pct > 0 ? an.increase : an.decrease, { pct: Math.abs(insights.increase_pct) })
    : an.noTrend;
  const Section = ({ title, items }: { title: string; items: React.ReactNode[] }) => (
    <Card>
      <CardHeader title={title} />
      {items.length ? <ul className="divide-y divide-line">{items}</ul> : <p className="px-5 py-4 text-[14px] text-mute">{an.none}</p>}
    </Card>
  );
  return (
    <div className="grid gap-4">
      <p className="text-[13px] text-mute">{an.method}</p>
      <Card className="p-5">
        <p className="text-[13px] font-semibold uppercase tracking-wide text-mute">{an.trend}</p>
        <p className={cn("mt-2 text-[16px] font-semibold", (insights.increase_pct ?? 0) >= 20 ? "text-warning-700" : "text-ink")}>{trend}</p>
        {insights.avg_per_vehicle != null ? <p className="mt-1 text-[13.5px] text-mute">{fmt(an.avg, { avg: money(insights.avg_per_vehicle) })}</p> : null}
      </Card>
      <Section title={an.costly} items={insights.costly_vehicles.map((v) => (
        <li key={v.vehicle_id}><Link href={`/vehicles/${v.vehicle_id}?tab=expenses`} className="flex flex-wrap items-center gap-2 px-5 py-3 hover:bg-canvas"><span className="plate text-[12px]">{v.plate}</span><span className="text-[14px] text-ink-soft">{fmt(an.costlyItem, { total: money(v.total), ratio: String(v.ratio).replace(".", locale === "fr" ? "," : ".") })}</span></Link></li>
      ))} />
      <Section title={an.repeated} items={insights.repeated_repairs.map((r) => (
        <li key={`${r.vehicle_id}-${r.kind}`}><Link href={`/vehicles/${r.vehicle_id}?tab=repairs`} className="flex flex-wrap items-center gap-2 px-5 py-3 hover:bg-canvas"><span className="plate text-[12px]">{r.plate}</span><span className="text-[14px] text-ink-soft">{fmt(an.repeatedItem, { kind: t.maintenanceKinds[r.kind], count: r.occurrences, total: money(r.total) })}</span></Link></li>
      ))} />
      <Section title={an.immobilizations} items={insights.frequent_immobilizations.map((r) => (
        <li key={r.vehicle_id}><Link href={`/vehicles/${r.vehicle_id}?tab=history`} className="flex flex-wrap items-center gap-2 px-5 py-3 hover:bg-canvas"><span className="plate text-[12px]">{r.plate}</span><span className="text-[14px] text-ink-soft">{fmt(an.immobItem, { count: r.occurrences })}</span></Link></li>
      ))} />
    </div>
  );
}

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ tab?: string; doc?: string; failed?: string; saved?: string }> }) {
  const sp = await searchParams;
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  const as = t.assistant;
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : sp.tab === "reports" ? "analysis" : "invoices";
  const provider = aiProvider();
  const writer = can.writeFleet(ctx.role);

  let body: React.ReactNode;
  if (tab === "invoices") {
    if (!hasFeature(ctx.subscription, "ai_invoices")) body = <Upsell feature="ai_invoices" t={t} />;
    else if (!writer) body = <Notice tone="info">{t.upsell.readOnly}</Notice>;
    else if (sp.doc && /^[0-9a-f-]{36}$/.test(sp.doc)) body = <InvoiceReview ctx={ctx} t={t} docId={sp.doc} failed={sp.failed === "1"} />;
    else body = provider ? <Card className="p-5"><InvoiceUpload /></Card> : null;
  } else if (tab === "ask") {
    body = !hasFeature(ctx.subscription, "ai_invoices") ? <Upsell feature="ai_invoices" t={t} /> : provider ? <Card className="p-5"><AskFleet /></Card> : null;
  } else if (!hasFeature(ctx.subscription, "ai_expense_analysis")) {
    body = <Upsell feature="ai_expense_analysis" t={t} />;
  } else {
    const { data } = await ctx.supabase.rpc("expense_insights", { p_org: ctx.org.id });
    const analysis = <Analysis insights={data as Insights} t={t} locale={locale} currency={ctx.org.currency} />;
    const { data: reports } = await ctx.supabase.from("ai_reports").select("id, kind, content, provider, created_at").eq("organization_id", ctx.org.id).order("created_at", { ascending: false }).limit(20);
    const list = (reports ?? []) as Array<{ id: string; kind: string; content: ReportContent; provider: string; created_at: string }>;
    body = (
      <div className="grid gap-6">
      {analysis}
      <div className="grid gap-4">
        <h2 className="mt-2 text-[18px] font-bold text-navy-900">{as.tabs.reports}</h2>
        {writer && provider ? <GenerateReportButton /> : null}
        <p className="text-[13px] text-mute">{as.reports.basedOn}</p>
        {list.length === 0 ? <Card><EmptyState title={as.reports.empty} /></Card> : list.map((r) => (
          <Card key={r.id}>
            <CardHeader
              title={fmt(as.reports.generatedOn, { date: formatDate(r.created_at, locale, { dateStyle: "long" }) })}
              description={`${t.xAsk.reportKinds[r.kind] ?? ""}${r.provider === "demo" ? " · DEMO" : ""}`}
              action={writer ? <ConfirmAction action={deleteReport.bind(null, r.id)} label={as.reports.delete} message={as.reports.confirmDelete} variant="ghost" size="sm" icon={<Trash2 className="h-4 w-4" />} /> : null}
            />
            <div className="flex flex-col gap-4 p-5 text-[14.5px] text-ink-soft">
              <div><p className="mb-1 text-[13px] font-semibold uppercase tracking-wide text-mute">{as.reports.summary}</p><p className="whitespace-pre-line">{r.content.summary}</p></div>
              {r.content.observations.length ? (
                <div>
                  <p className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-mute">{as.reports.observations}</p>
                  <ul className="flex flex-col gap-2">{r.content.observations.map((o, i) => (
                    <li key={i} className="flex gap-2"><Badge tone={o.severity === "warning" ? "warning" : "info"}>{o.title}</Badge><span>{o.detail}</span></li>
                  ))}</ul>
                </div>
              ) : null}
              {r.content.recommendations.length ? (
                <div>
                  <p className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-mute">{as.reports.recommendations}</p>
                  <ul className="list-disc ps-5">{r.content.recommendations.map((x, i) => <li key={i}>{x}</li>)}</ul>
                </div>
              ) : null}
            </div>
          </Card>
        ))}
      </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[960px]">
      <PageHeader sub={<SubNav group="logbook" />} title={<span className="inline-flex items-center gap-2"><Bot className="h-7 w-7 text-electric-600" />{as.title}</span>} description={t.simple.pageHelp.assistant} />
      <Flash saved={sp.saved} t={t} />
      <Notice tone="info" className="mb-4">{as.disclaimer}</Notice>
      {!provider ? <Notice tone="warning" className="mb-4">{as.notConfigured}</Notice> : provider === "demo" ? <Notice tone="warning" className="mb-4">{as.demoMode}</Notice> : null}
      <nav className="mb-5 flex gap-1 overflow-x-auto border-b border-line" aria-label="Tabs">
        {TABS.map((key) => (
          <Link key={key} href={`/assistant?tab=${key}`} aria-current={tab === key ? "page" : undefined}
            className={cn("whitespace-nowrap border-b-2 px-3 py-3 text-[14px] font-semibold", tab === key ? "border-electric-600 text-electric-700" : "border-transparent text-mute hover:text-ink")}>
            {key === "ask" ? t.xAsk.tab : as.tabs[key]}
          </Link>
        ))}
      </nav>
      {body}
    </div>
  );
}
