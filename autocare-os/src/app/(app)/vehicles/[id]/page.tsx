import { Archive, ArchiveRestore, ArrowLeft, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { VehicleStatusBadge, VehicleThumb } from "@/components/app/vehicle-bits";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/client";
import { Badge, EmptyState, Notice } from "@/components/ui/feedback";
import type { Dictionary } from "@/i18n/dictionaries";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate, formatMoney, formatNumber } from "@/i18n/format";
import type { Locale } from "@/i18n/config";
import { cn } from "@/lib/cn";
import { getAppContext } from "@/lib/context";
import { PHOTO_BUCKET, signedUrls } from "@/lib/storage";
import { can, type Vehicle } from "@/lib/types";
import { deleteVehicle, setVehicleArchived } from "../actions";

const TABS = ["general", "maintenance", "repairs", "expenses", "documents", "history"] as const;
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

function General({ v, t, locale }: { v: Vehicle; t: Dictionary; locale: Locale }) {
  const f = t.vehicles.fields;
  const empty = <span className="font-normal text-mute">{t.common.notSet}</span>;
  const date = (d: string | null) => (d ? formatDate(d, locale) : empty);
  return (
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
          <Row label={f.driver} value={<span className="font-normal text-mute">{t.vehicles.noDrivers}</span>} />
          {v.notes ? <div className="lg:col-span-2"><Row label={f.notes} value={<span className="whitespace-pre-line font-normal">{v.notes}</span>} /></div> : null}
        </dl>
      </Card>
    </div>
  );
}

export default async function VehiclePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; saved?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "general";
  const { t, locale } = await getI18n();
  const { supabase, org, role } = await getAppContext();

  const { data } = await supabase.from("vehicles").select("*").eq("id", id).eq("organization_id", org.id).maybeSingle();
  if (!data) notFound();
  const v = data as Vehicle;
  const urls = await signedUrls(supabase, PHOTO_BUCKET, [v.photo_path]);
  const writer = can.writeFleet(role);

  // Per-tab data (only what the open tab needs)
  let body: React.ReactNode = null;
  if (tab === "general") {
    body = <General v={v} t={t} locale={locale} />;
  } else if (tab === "maintenance" || tab === "repairs") {
    let q = supabase.from("maintenance_records").select("id, kind, title, performed_at, mileage, cost, garage_name, next_due_date, next_due_mileage").eq("vehicle_id", id).order("performed_at", { ascending: false });
    q = tab === "repairs" ? q.eq("kind", "repair") : q.neq("kind", "repair");
    const { data: rows } = await q;
    const list = (rows ?? []) as Array<{ id: string; kind: keyof Dictionary["maintenanceKinds"]; title: string | null; performed_at: string; mileage: number | null; cost: number | null; garage_name: string | null; next_due_date: string | null; next_due_mileage: number | null }>;
    body = (
      <Card>
        <Notice tone="info" className="m-4">{fmt(t.vehicles.tabPlanned, { phase: 2 })}</Notice>
        {list.length ? (
          <ul className="divide-y divide-line border-t border-line">
            {list.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-ink">{r.title || t.maintenanceKinds[r.kind]}</p>
                  <p className="text-[12.5px] text-mute">{[formatDate(r.performed_at, locale), r.mileage != null ? `${formatNumber(r.mileage, locale)} ${t.common.km}` : null, r.garage_name].filter(Boolean).join(" · ")}</p>
                </div>
                {r.cost != null ? <span className="tnum text-[14px] font-semibold">{formatMoney(Number(r.cost), org.currency, locale)}</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
    );
  } else if (tab === "expenses") {
    const { data: rows } = await supabase.from("expenses").select("id, category, amount, currency, spent_at, description").eq("vehicle_id", id).order("spent_at", { ascending: false });
    const list = (rows ?? []) as Array<{ id: string; category: keyof Dictionary["expenseCategories"]; amount: number; currency: string; spent_at: string; description: string | null }>;
    body = (
      <Card>
        <Notice tone="info" className="m-4">{fmt(t.vehicles.tabPlanned, { phase: 3 })}</Notice>
        {list.length ? (
          <ul className="divide-y divide-line border-t border-line">
            {list.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-ink">{t.expenseCategories[e.category]}</p>
                  <p className="truncate text-[12.5px] text-mute">{[formatDate(e.spent_at, locale), e.description].filter(Boolean).join(" · ")}</p>
                </div>
                <span className="tnum text-[14px] font-semibold">{formatMoney(Number(e.amount), e.currency, locale)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
    );
  } else if (tab === "documents") {
    const { data: rows } = await supabase.from("vehicle_documents").select("id, title, type, expires_at").eq("vehicle_id", id).order("created_at", { ascending: false });
    const list = (rows ?? []) as Array<{ id: string; title: string; type: string; expires_at: string | null }>;
    body = (
      <Card>
        <Notice tone="info" className="m-4">{fmt(t.vehicles.tabPlanned, { phase: 3 })}</Notice>
        {list.length ? (
          <ul className="divide-y divide-line border-t border-line">
            {list.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <p className="text-[14px] font-semibold text-ink">{d.title}</p>
                {d.expires_at ? <Badge tone={d.expires_at < new Date().toISOString().slice(0, 10) ? "danger" : "neutral"}>{formatDate(d.expires_at, locale)}</Badge> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
    );
  } else {
    const { data: rows } = await supabase.from("audit_logs").select("id, action, entity, actor_id, changes, created_at").eq("vehicle_id", id).order("created_at", { ascending: false }).limit(100);
    const logs = (rows ?? []) as Array<{ id: number; action: "insert" | "update" | "delete"; entity: keyof Dictionary["vehicles"]["history"]["entities"]; actor_id: string | null; changes: Record<string, { from: unknown; to: unknown }> | null; created_at: string }>;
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
    body = (
      <Card>
        {logs.length === 0 ? (
          <EmptyState title={t.vehicles.historyEmpty} />
        ) : (
          <ol className="divide-y divide-line">
            {logs.map((l) => {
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
      </Card>
    );
  }

  const saved = sp.saved as "created" | "updated" | "archived" | "restored" | undefined;
  const savedMsg = saved ? { created: t.vehicles.created, updated: t.vehicles.updated, archived: t.vehicles.archivedDone, restored: t.vehicles.restored }[saved] : null;

  return (
    <>
      <Link href="/vehicles" className="mb-3 inline-flex items-center gap-1 text-[13px] font-medium text-mute hover:text-ink"><ArrowLeft className="h-4 w-4" />{t.nav.vehicles}</Link>
      {savedMsg ? <Notice tone="success" className="mb-4">{savedMsg}</Notice> : null}
      {v.archived_at ? <Notice tone="warning" className="mb-4">{t.vehicles.archived} · {formatDate(v.archived_at, locale)}</Notice> : null}

      <Card className="mb-6 overflow-hidden">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
          <VehicleThumb url={v.photo_path ? urls[v.photo_path] : null} className="aspect-[4/3] w-full sm:w-44" />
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
              className={cn("whitespace-nowrap border-b-2 px-3 py-3 text-[13.5px] font-semibold transition-colors", tab === key ? "border-electric-600 text-electric-700" : "border-transparent text-mute hover:text-ink")}>
              {t.vehicles.tabs[key]}
            </Link>
          ))}
        </nav>
      </Card>

      {body}
    </>
  );
}
