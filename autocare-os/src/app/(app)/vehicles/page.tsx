import { SubNav } from "@/components/app/sub-nav";
import { Car, Plus, ScanLine, Search } from "lucide-react";
import Link from "next/link";
import { VehicleStatusBadge, VehicleThumb } from "@/components/app/vehicle-bits";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { EmptyState, Notice } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/form";
import { getI18n } from "@/i18n/server";
import { fmt, formatNumber } from "@/i18n/format";
import { getAppContext } from "@/lib/context";
import { PHOTO_BUCKET, signedUrls } from "@/lib/storage";
import { can, VEHICLE_STATUSES, type Vehicle, type VehicleStatus } from "@/lib/types";

export async function generateMetadata() {
  return { title: (await getI18n()).t.vehicles.title };
}

type SP = { q?: string; status?: string; archived?: string; saved?: string };

export default async function VehiclesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { t, locale } = await getI18n();
  const { supabase, org, role, subscription } = await getAppContext();

  // Strip characters that have a meaning in PostgREST filter syntax.
  const q = (sp.q ?? "").replace(/[%,()*\\:"']/g, " ").trim().slice(0, 60);
  const status = VEHICLE_STATUSES.includes(sp.status as VehicleStatus) ? (sp.status as VehicleStatus) : null;
  const showArchived = sp.archived === "1";

  let query = supabase
    .from("vehicles")
    .select("id, plate, brand, model, version, year, fuel, mileage, status, owner_name, photo_path, archived_at")
    .eq("organization_id", org.id)
    .order("archived_at", { ascending: true, nullsFirst: true })
    .order("plate");
  if (!showArchived) query = query.is("archived_at", null);
  if (status) query = query.eq("status", status);
  if (q) {
    const plateKey = q.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    const ors = [`brand.ilike.%${q}%`, `model.ilike.%${q}%`, `owner_name.ilike.%${q}%`];
    if (plateKey) ors.push(`plate_normalized.ilike.%${plateKey}%`);
    query = query.or(ors.join(","));
  }

  const [{ data, error }, { count: liveCount }] = await Promise.all([
    query.limit(500),
    supabase.from("vehicles").select("id", { count: "exact", head: true }).eq("organization_id", org.id).is("archived_at", null),
  ]);
  if (error) console.error("[vehicles]", error.message);
  const vehicles = (data ?? []) as Vehicle[];
  const urls = await signedUrls(supabase, PHOTO_BUCKET, vehicles.map((v) => v.photo_path));
  const writer = can.writeFleet(role);
  const filtering = !!(q || status || showArchived);

  return (
    <>
      <PageHeader sub={<SubNav group="fleet" />}
        title={t.vehicles.title}
        description={t.simple.pageHelp.vehicles}
        actions={writer ? <><ButtonLink href="/autoscan" variant="secondary"><ScanLine className="h-4 w-4" />{t.ui.scan}</ButtonLink><ButtonLink href="/vehicles/new"><Plus className="h-4 w-4" />{t.vehicles.add}</ButtonLink></> : null}
      />
      {sp.saved === "deleted" ? <Notice tone="success" className="mb-4">{t.vehicles.deleted}</Notice> : null}
      {error ? <Notice tone="danger" className="mb-4">{t.errors.generic}</Notice> : null}

      <form className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center" role="search">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" aria-hidden />
          <Input name="q" defaultValue={sp.q ?? ""} placeholder={t.vehicles.searchPlaceholder} className="ps-9" aria-label={t.common.search} />
        </div>
        <Select name="status" defaultValue={status ?? ""} className="sm:w-52" aria-label={t.vehicles.filterStatus}>
          <option value="">{t.vehicles.allStatuses}</option>
          {VEHICLE_STATUSES.map((s) => <option key={s} value={s}>{t.vehicles.statuses[s]}</option>)}
        </Select>
        <label className="flex h-11 items-center gap-2 px-1 text-[13.5px] text-ink-soft">
          <input type="checkbox" name="archived" value="1" defaultChecked={showArchived} className="accent-[var(--color-electric-600)]" />
          {t.vehicles.showArchived}
        </label>
        <Button type="submit" variant="secondary">{t.common.search}</Button>
      </form>

      <Card className="bg-surface/70">
        {vehicles.length === 0 ? (
          filtering ? (
            <EmptyState icon={<Search className="h-5 w-5" />} title={t.vehicles.noResults} />
          ) : (
            <EmptyState icon={<Car className="h-5 w-5" />} title={t.vehicles.emptyTitle} body={t.vehicles.emptyBody}
              action={writer ? <ButtonLink href="/vehicles/new"><Plus className="h-4 w-4" />{t.vehicles.add}</ButtonLink> : null} />
          )
        ) : (
          <ul className="stagger grid gap-4 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-3">
            {vehicles.map((v) => (
              <li key={v.id} data-vehicle-card>
                <Link href={`/vehicles/${v.id}`} className={`lift group block overflow-hidden rounded-[18px] border border-line/80 bg-surface ${v.archived_at ? "opacity-60" : ""}`}>
                  <div className="relative">
                    <VehicleThumb url={v.photo_path ? urls[v.photo_path] : null} model={v.model} fuel={v.fuel} className="aspect-[16/9] w-full rounded-none ring-0" />
                    <div className="absolute start-3 top-3"><VehicleStatusBadge status={v.archived_at ? "archived" : v.status} t={t} /></div>
                  </div>
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="plate text-[13px]">{v.plate}</span>
                      {v.mileage != null ? <span className="tnum text-[13px] font-semibold text-ink-soft">{formatNumber(v.mileage, locale)} {t.common.km}</span> : null}
                    </div>
                    <p className="mt-2.5 truncate text-[16px] font-bold text-navy-900 transition-colors group-hover:text-electric-700">{[v.brand, v.model].filter(Boolean).join(" ") || t.common.notSet}</p>
                    <p className="truncate text-[13px] text-mute">{[v.version, v.year, v.fuel ? t.vehicles.fuels[v.fuel] : null].filter(Boolean).join(" · ") || "—"}</p>
                    {v.owner_name ? <p className="mt-2 truncate text-[12.5px] text-mute">{v.owner_name}</p> : null}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="mt-3 text-center text-[12.5px] text-mute">{fmt(t.vehicles.subtitle, { count: liveCount ?? 0, limit: subscription?.plan?.vehicle_limit ?? 0 })}</p>
    </>
  );
}
