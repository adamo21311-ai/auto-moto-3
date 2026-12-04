import { Archive, ArchiveRestore, ArrowLeft, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExportButtons } from "@/components/app/export-buttons";
import { Flash } from "@/components/app/flash";
import { VehicleLogbook, type LogItem } from "@/components/app/vehicle-logbook";
import { QrCard } from "@/components/app/qr-card";
import { VehicleStatusBadge, VehicleThumb } from "@/components/app/vehicle-bits";
import { Toast } from "@/components/ui/toast";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/client";
import { Badge, EmptyState, Notice } from "@/components/ui/feedback";
import type { Dictionary } from "@/i18n/dictionaries";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate, formatMoney, formatNumber } from "@/i18n/format";
import type { Locale } from "@/i18n/config";
import { cn } from "@/lib/cn";
import { getAppContext } from "@/lib/context";
import { hasFeature } from "@/lib/features";
import { DOCUMENT_BUCKET } from "@/lib/files";
import { loadMaintenance } from "@/lib/maintenance-query";
import { PHOTO_BUCKET, signedUrls } from "@/lib/storage";
import { can, type Vehicle } from "@/lib/types";
import { deleteVehicle, setVehicleArchived } from "../actions";
import { setReportStatus } from "../qr-actions";

// Five tabs. Older links (?tab=repairs|reports|history) still land on the right place.
const TABS = ["general", "logbook", "activity"] as const;
const TAB_ALIASES: Record<string, (typeof TABS)[number]> = { maintenance: "logbook", repairs: "logbook", expenses: "logbook", documents: "logbook", reports: "activity", history: "activity" };
type Tab = (typeof TABS)[number];

const FIELD_LABEL: Record<string, keyof Dictionary["vehicles"]["fields"]> = {
  plate: "plate", vin: "vin", brand: "brand", model: "model", version: "version", engine: "engine", fuel: "fuel",
  power_hp: "power", year: "year", first_registration_date: "firstRegistration", purchase_date: "purchaseDate",
  mileage: "mileage", status: "status", owner_name: "owner", driver_id: "driver", photo_path: "photo", color: "color", notes: "notes",
};

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, org } = await getAppContext();
  const { data } = await supabase.from("vehicles").select("plate").eq("id", id).eq("organization_id", org.id).maybeSingle();
  return { title: data?.plate ?? (await getI18n()).t.vehicles.title };
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-4">
      <dt className="text-[13px] text-mute sm:w-56 sm:shrink-0">{label}</dt>
      <dd className="text-[14.5px] font-medium text-ink">{value}</dd>
    </div>
  );
}

function General({ v, t, locale, driverName }: { v: Vehicle; t: Dictionary; locale: Locale; driverName: string | null }) {
  const f = t.vehicles.fields;
  const empty = <span className="font-normal text-mute">{t.common.notSet}</span>;
  const date = (d: string | null) => (d ? formatDate(d, locale) : empty);
  const fuelEmoji: Record<string, string> = { electric: "⚡", hybrid: "🌿", plugin_hybrid: "🔌", diesel: "🛢️", petrol: "⛽", lpg: "🔥", cng: "🔥", hydrogen: "💧", other: "🚗" };
  const tiles = [
    { emoji: "🛣️", label: f.mileage, value: v.mileage != null ? `${formatNumber(v.mileage, locale)} ${t.common.km}` : null },
    { emoji: v.fuel ? fuelEmoji[v.fuel] : "⛽", label: f.fuel, value: v.fuel ? t.vehicles.fuels[v.fuel] : null },
    { emoji: "📅", label: f.year, value: v.year ? String(v.year) : null },
    { emoji: "🧑‍✈️", label: f.driver, value: driverName },
  ];
  return (
    <div className="grid gap-5">
      <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className="lift min-w-0 rounded-[18px] border border-line/80 bg-surface p-4 shadow-[var(--shadow-card)]">
            <p className="text-[22px]" aria-hidden>{tile.emoji}</p>
            <p className="mt-2 text-[12.5px] font-medium text-mute">{tile.label}</p>
            <p className="mt-0.5 truncate text-[16px] font-bold text-ink">{tile.value ?? <span className="text-[14px] font-normal text-mute">{t.common.notSet}</span>}</p>
          </div>
        ))}
      </div>
      <details className="group rounded-[18px] border border-line/80 bg-surface shadow-[var(--shadow-card)]">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 text-[15px] font-semibold text-ink">
          {t.simple.moreDetails}
          <span className="text-[20px] text-mute transition-transform group-open:rotate-45" aria-hidden>+</span>
        </summary>
        <div className="border-t border-line p-4">
    <div className="grid gap-6 lg:grid-cols-2">
          <Card className="px-5 py-2">
            <h3 className="pt-3 text-[13px] font-semibold uppercase tracking-wide text-mute">{t.vehicles.sections.identity}</h3>
            <dl className="divide-y divide-line">
              <Row label={f.plate} value={<span className="plate text-[13px]">{v.plate}</span>} />
              <Row label={f.vin} value={v.vin ? <span className="font-mono text-[13.5px]">{v.vin}</span> : empty} />
              <Row label={f.brand} value={v.brand ?? empty} />
              <Row label={f.model} value={v.model ?? empty} />
              <Row label={f.version} value={v.version ?? empty} />
              <Row label={f.color} value={v.color ?? empty} />
            </dl>
          </Card>
          <Card className="px-5 py-2">
            <h3 className="pt-3 text-[13px] font-semibold uppercase tracking-wide text-mute">{t.vehicles.sections.technical}</h3>
            <dl className="divide-y divide-line">
              <Row label={f.engine} value={v.engine ?? empty} />
              <Row label={f.fuel} value={v.fuel ? t.vehicles.fuels[v.fuel] : empty} />
              <Row label={f.power} value={v.power_hp ? `${v.power_hp} ${t.common.hp}` : empty} />
              <Row label={f.year} value={v.year ?? empty} />
              <Row label={f.firstRegistration} value={date(v.first_registration_date)} />
            </dl>
          </Card>
          <Card className="px-5 py-2 lg:col-span-2">
            <h3 className="pt-3 text-[13px] font-semibold uppercase tracking-wide text-mute">{t.vehicles.sections.usage}</h3>
            <dl className="grid divide-y divide-line lg:grid-cols-2 lg:gap-x-8 lg:divide-y-0">
              <Row label={f.mileage} value={v.mileage != null ? (
                <span className="tnum">{formatNumber(v.mileage, locale)} {t.common.km}{v.mileage_updated_at ? <span className="ms-2 text-[12.5px] font-normal text-mute">{fmt(t.vehicles.mileageUpdated, { date: formatDate(v.mileage_updated_at, locale) })}</span> : null}</span>
              ) : empty} />
              <Row label={f.purchaseDate} value={date(v.purchase_date)} />
              <Row label={f.owner} value={v.owner_name ?? empty} />
              <Row label={f.driver} value={driverName ?? empty} />
              {v.notes ? <div className="lg:col-span-2"><Row label={f.notes} value={<span className="whitespace-pre-line font-normal">{v.notes}</span>} /></div> : null}
            </dl>
          </Card>
        </div>
    
        </div>
      </details>
    </div>
  );
}

export default async function VehiclePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; saved?: string; all?: string; f?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : TAB_ALIASES[sp.tab ?? ""] ?? "general";
  const { t, locale } = await getI18n();
  const { supabase, org, role } = await getAppContext();

  const { data } = await supabase.from("vehicles").select("*").eq("id", id).eq("organization_id", org.id).maybeSingle();
  if (!data) notFound();
  const v = data as Vehicle;
  const urls = await signedUrls(supabase, PHOTO_BUCKET, [v.photo_path]);
  const writer = can.writeFleet(role);

  // Per-tab data (only what the open tab needs)
  const ctx = await getAppContext();
  let body: React.ReactNode = null;
  if (tab === "general") {
    const [{ data: driver }, { data: qr }] = await Promise.all([
      v.driver_id ? supabase.from("drivers").select("full_name, phone").eq("id", v.driver_id).maybeSingle() : Promise.resolve({ data: null }),
      supabase.from("qr_codes").select("token, active").eq("vehicle_id", id).maybeSingle(),
    ]);
    const qrEnabled = hasFeature(ctx.subscription, "qr_codes");
    body = (
      <div className="grid gap-6">
        <General v={v} t={t} locale={locale} driverName={driver ? [driver.full_name, driver.phone].filter(Boolean).join(" · ") : null} />
        <QrCard vehicleId={id} qr={qr} enabled={qrEnabled} writer={writer} t={t} />
      </div>
    );
  } else if (tab === "logbook") {
    const filter = ["work", "expense", "document"].includes(sp.f ?? "") ? (sp.f as LogItem["type"]) : null;
    const [{ rows: work }, { data: exp }, { data: docRows }] = await Promise.all([
      loadMaintenance(ctx, { vehicleId: id }),
      supabase.from("expenses").select("id, category, amount, currency, spent_at, description").eq("vehicle_id", id).is("maintenance_record_id", null),
      supabase.from("vehicle_documents").select("id, title, type, expires_at, issued_at, created_at, file_path").eq("vehicle_id", id),
    ]);
    const docUrls = await signedUrls(supabase, DOCUMENT_BUCKET, (docRows ?? []).map((d: { file_path: string }) => d.file_path), 600);
    const all: LogItem[] = [
      ...work.map((row) => ({ type: "work" as const, date: row.performed_at, row })),
      ...((exp ?? []) as Array<{ id: string; category: keyof Dictionary["expenseCategories"]; amount: number; currency: string; spent_at: string; description: string | null }>).map((e) => ({ type: "expense" as const, date: e.spent_at, id: e.id, category: e.category, amount: Number(e.amount), currency: e.currency, description: e.description })),
      ...((docRows ?? []) as Array<{ id: string; title: string; type: keyof Dictionary["documents"]["types"]; expires_at: string | null; issued_at: string | null; created_at: string; file_path: string }>).map((d) => ({ type: "document" as const, date: d.issued_at ?? d.created_at.slice(0, 10), id: d.id, title: d.title, docType: d.type, expires_at: d.expires_at, url: docUrls[d.file_path] ?? null })),
    ].sort((x, y) => y.date.localeCompare(x.date));
    const items = filter ? all.filter((x) => x.type === filter) : all;
    const spent = work.reduce((sum, w) => sum + Number(w.cost ?? 0), 0) + ((exp ?? []) as Array<{ amount: number }>).reduce((sum, e) => sum + Number(e.amount), 0);
    const counts = { work: work.length, expense: (exp ?? []).length, document: (docRows ?? []).length };
    const chip = (key: LogItem["type"] | null, label: string, count: number) => (
      <Link key={label} href={`/vehicles/${id}?tab=logbook${key ? `&f=${key}` : ""}`} aria-current={filter === key ? "page" : undefined}
        className={cn("press inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors", filter === key ? "border-transparent bg-brand text-white" : "border-line bg-surface text-ink-soft hover:border-electric-600/40")}>
        {label}<span className={cn("rounded-full px-1.5 text-[11px]", filter === key ? "bg-white/20" : "bg-canvas text-mute")}>{count}</span>
      </Link>
    );
    body = (
      <div className="grid min-w-0 grid-cols-1 gap-5">
        <div className="stagger grid grid-cols-3 gap-2 sm:gap-3">
          {[
            { label: t.expenses.title, value: formatMoney(spent, org.currency, locale), tone: "from-electric-600 to-violet-600" },
            { label: t.maintenance.title, value: String(counts.work), tone: "from-cyan-600 to-electric-600" },
            { label: t.documents.title, value: String(counts.document), tone: "from-violet-600 to-rose-600" },
          ].map((k) => (
            <div key={k.label} className="min-w-0 rounded-[16px] border border-line/80 bg-surface p-3 shadow-[var(--shadow-card)] sm:p-4">
              <p className="truncate text-[12.5px] font-medium text-mute">{k.label}</p>
              <p className={`tnum mt-1 bg-gradient-to-r ${k.tone} bg-clip-text text-[17px] font-bold text-transparent sm:text-[26px]`}>{k.value}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {chip(null, t.common.seeAll, all.length)}
            {chip("work", t.maintenance.title, counts.work)}
            {chip("expense", t.expenses.title, counts.expense)}
            {chip("document", t.documents.title, counts.document)}
          </div>
          {writer && !v.archived_at ? (
            <div className="flex flex-wrap gap-2">
              <ButtonLink size="sm" href={`/maintenance/new?vehicle=${id}`}><Plus className="h-4 w-4" />{t.maintenance.add}</ButtonLink>
              <ButtonLink size="sm" variant="secondary" href={`/expenses/new?vehicle=${id}`}><Plus className="h-4 w-4" />{t.expenses.add}</ButtonLink>
              <ButtonLink size="sm" variant="secondary" href={`/documents?vehicle=${id}#upload`}><Plus className="h-4 w-4" />{t.documents.upload}</ButtonLink>
            </div>
          ) : null}
        </div>
        {items.length ? <VehicleLogbook items={items} t={t} locale={locale} currency={org.currency} editable={writer} /> : <Card><EmptyState title={t.maintenance.empty} /></Card>}
      </div>
    );
  } else {
    const { data: rows } = await supabase.from("vehicle_reports").select("id, kind, description, mileage, photo_paths, reporter_name, reporter_contact, status, created_at").eq("vehicle_id", id).order("created_at", { ascending: false }).limit(100);
    const reports = (rows ?? []) as Array<{ id: string; kind: "problem" | "mileage" | "incident"; description: string | null; mileage: number | null; photo_paths: string[]; reporter_name: string | null; reporter_contact: string | null; status: "open" | "acknowledged" | "resolved"; created_at: string }>;
    const urls = await signedUrls(supabase, DOCUMENT_BUCKET, reports.flatMap((r) => r.photo_paths), 600);
    const reportsCard = (
      <Card>
        <CardHeader title={t.ui.activityReports} />
        {reports.length === 0 ? <EmptyState title={t.reports.empty} /> : (
          <ul className="divide-y divide-line">
            {reports.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={r.kind === "incident" ? "danger" : r.kind === "problem" ? "warning" : "info"}>{t.driverForm.kinds[r.kind]}</Badge>
                  <Badge tone={r.status === "open" ? "warning" : r.status === "resolved" ? "success" : "neutral"}>{t.reports.statuses[r.status]}</Badge>
                  <span className="text-[12.5px] text-mute">{formatDate(r.created_at, locale, { dateStyle: "medium", timeStyle: "short" })} · {fmt(t.reports.by, { name: r.reporter_name || t.reports.anonymous })}{r.reporter_contact ? ` (${r.reporter_contact})` : ""}</span>
                </div>
                {r.mileage != null ? <p className="tnum text-[14px] font-semibold">{formatNumber(r.mileage, locale)} {t.common.km}</p> : null}
                {r.description ? <p className="whitespace-pre-line text-[14px] text-ink-soft">{r.description}</p> : null}
                {r.photo_paths.length ? (
                  <div className="flex flex-wrap gap-2">
                    {r.photo_paths.map((p) => urls[p] ? (
                      <a key={p} href={urls[p]} target="_blank" rel="noopener noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={urls[p]} alt="" className="h-20 w-24 rounded-[8px] object-cover" />
                      </a>
                    ) : null)}
                  </div>
                ) : null}
                {writer && r.status !== "resolved" ? (
                  <div className="flex gap-2">
                    {r.status === "open" ? <ConfirmAction action={setReportStatus.bind(null, r.id, "acknowledged")} label={t.reports.acknowledge} message={t.driverForm.kinds[r.kind]} confirmVariant="primary" size="sm" /> : null}
                    <ConfirmAction action={setReportStatus.bind(null, r.id, "resolved")} label={t.reports.resolve} message={t.driverForm.kinds[r.kind]} confirmVariant="primary" size="sm" variant="ghost" />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
    const showAll = sp.all === "1";
    const { data: logRows } = await supabase.from("audit_logs").select("id, action, entity, actor_id, changes, created_at").eq("vehicle_id", id).order("created_at", { ascending: false }).limit(100);
    const logs = (logRows ?? []) as Array<{ id: number; action: "insert" | "update" | "delete"; entity: keyof Dictionary["vehicles"]["history"]["entities"]; actor_id: string | null; changes: Record<string, { from: unknown; to: unknown }> | null; created_at: string }>;
    const actorIds = [...new Set(logs.map((l) => l.actor_id).filter(Boolean))] as string[];
    const { data: people } = actorIds.length ? await supabase.from("profiles").select("id, full_name, email").in("id", actorIds) : { data: [] };
    const names = new Map((people ?? []).map((p: { id: string; full_name: string | null; email: string | null }) => [p.id, p.full_name || p.email || ""]));
    const show = (field: string, value: unknown) => {
      if (value == null || value === "") return "—";
      if (field === "status") return t.vehicles.statuses[value as keyof typeof t.vehicles.statuses] ?? String(value);
      if (field === "fuel") return t.vehicles.fuels[value as keyof typeof t.vehicles.fuels] ?? String(value);
      if (field === "photo_path" || field === "driver_id") return "✓";
      if (field === "mileage") return `${formatNumber(Number(value), locale)} ${t.common.km}`;
      return String(value);
    };
    const historyCard = (
      <Card>
        <CardHeader title={t.ui.activityHistory} />
        {logs.length === 0 ? (
          <EmptyState title={t.vehicles.historyEmpty} />
        ) : (
          <ol className="divide-y divide-line">
            {logs.slice(0, showAll ? logs.length : 8).map((l) => {
              const changes = l.action === "update" && l.changes ? Object.entries(l.changes).filter(([k]) => FIELD_LABEL[k] || k === "archived_at") : [];
              return (
                <li key={l.id} className="px-5 py-3.5">
                  <p className="text-[14px] text-ink">
                    <span className="font-semibold">{t.vehicles.history[l.action]}</span>
                    {" · "}{t.vehicles.history.entities[l.entity] ?? l.entity}
                    <span className="text-mute"> {fmt(t.vehicles.history.by, { name: (l.actor_id && names.get(l.actor_id)) || t.vehicles.history.system })}</span>
                  </p>
                  <p className="text-[12.5px] text-mute">{formatDate(l.created_at, locale, { dateStyle: "medium", timeStyle: "short" })}</p>
                  {changes.length ? (
                    <ul className="mt-2 space-y-0.5 text-[13px] text-ink-soft">
                      {changes.map(([k, c]) => (
                        <li key={k}>
                          <span className="text-mute">{k === "archived_at" ? t.vehicles.archived : t.vehicles.fields[FIELD_LABEL[k]]} :</span>{" "}
                          {k === "archived_at" ? (c.to ? t.common.yes : t.common.no) : <>{show(k, c.from)} → <span className="font-medium text-ink">{show(k, c.to)}</span></>}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
        {!showAll && logs.length > 8 ? (
          <div className="border-t border-line px-5 py-3 text-center">
            <Link href={`/vehicles/${id}?tab=activity&all=1`} className="text-[13.5px] font-semibold text-electric-600 hover:underline">{t.common.seeAll} ({logs.length})</Link>
          </div>
        ) : null}
      </Card>
    );
    const exportCard = hasFeature(ctx.subscription, "exports") ? (
      <Card className="p-5">
        <ExportButtons href={`/api/export/vehicle?id=${id}`} t={t} label={t.xExports.history} formats={["pdf", "xlsx"]} />
      </Card>
    ) : null;
    body = <div className="stagger grid gap-6">{exportCard}{reportsCard}{historyCard}</div>;
  }

  const saved = sp.saved as "created" | "updated" | "archived" | "restored" | undefined;
  const savedMsg = saved ? ({ created: t.vehicles.created, updated: t.vehicles.updated, archived: t.vehicles.archivedDone, restored: t.vehicles.restored } as Record<string, string>)[saved] : null;

  return (
    <>
      <Link href="/vehicles" className="mb-3 inline-flex items-center gap-1 text-[13px] font-medium text-mute hover:text-ink"><ArrowLeft className="h-4 w-4" />{t.nav.vehicles}</Link>
      {savedMsg ? <Toast message={savedMsg} celebrate={saved === "created"} /> : <Flash saved={sp.saved} t={t} />}
      {v.archived_at ? <Notice tone="warning" className="mb-4">{t.vehicles.archived} · {formatDate(v.archived_at, locale)}</Notice> : null}

      <Card className="mb-6 overflow-hidden">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
          <VehicleThumb url={v.photo_path ? urls[v.photo_path] : null} model={v.model} fuel={v.fuel} className="h-36 w-full sm:aspect-[16/10] sm:h-auto sm:w-52" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="plate text-[15px]">{v.plate}</span>
              <VehicleStatusBadge status={v.archived_at ? "archived" : v.status} t={t} />
            </div>
            <h1 className="mt-2 text-[24px] font-bold tracking-tight text-navy-900">{[v.brand, v.model].filter(Boolean).join(" ") || t.common.notSet}</h1>
            <p className="text-[14px] text-mute">{[v.version, v.year, v.fuel ? t.vehicles.fuels[v.fuel] : null, v.mileage != null ? `${formatNumber(v.mileage, locale)} ${t.common.km}` : null].filter(Boolean).join(" · ")}</p>
          </div>
          {writer ? (
            <div className="flex flex-wrap gap-2 sm:flex-col sm:items-stretch">
              <ButtonLink href={`/vehicles/${id}/edit`} variant="primary"><Pencil className="h-4 w-4" />{t.common.edit}</ButtonLink>
              {v.archived_at ? (
                <ConfirmAction action={setVehicleArchived.bind(null, id, false)} label={t.common.restore} message={t.vehicles.confirmRestore} confirmVariant="primary" icon={<ArchiveRestore className="h-4 w-4" />} />
              ) : (
                <ConfirmAction action={setVehicleArchived.bind(null, id, true)} label={t.common.archive} message={t.vehicles.confirmArchive} confirmVariant="navy" icon={<Archive className="h-4 w-4" />} />
              )}
              <ConfirmAction action={deleteVehicle.bind(null, id)} label={t.common.delete} message={t.vehicles.confirmDelete} variant="ghost" icon={<Trash2 className="h-4 w-4" />} />
            </div>
          ) : null}
        </div>
        <nav className="-mb-px flex overflow-x-auto border-t border-line px-2" aria-label="Tabs">
          {TABS.map((key) => (
            <Link key={key} href={key === "general" ? `/vehicles/${id}` : `/vehicles/${id}?tab=${key}`} aria-current={tab === key ? "page" : undefined}
              className={cn("relative whitespace-nowrap px-4 py-3.5 text-[14px] font-semibold transition-colors", tab === key ? "text-electric-700" : "text-mute hover:text-ink")}>
              {tab === key ? <span className="absolute inset-x-3 bottom-0 h-[3px] rounded-full bg-brand" aria-hidden /> : null}
              {key === "general" ? t.ui.overview : key === "activity" ? t.ui.activity : t.ui.logbook}
            </Link>
          ))}
        </nav>
      </Card>

      {body}
    </>
  );
}
