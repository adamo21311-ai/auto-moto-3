import { SubNav } from "@/components/app/sub-nav";
import { Plus, Wrench } from "lucide-react";
import { Flash } from "@/components/app/flash";
import { MaintenanceList } from "@/components/app/maintenance-list";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { EmptyState, Notice } from "@/components/ui/feedback";
import { Select } from "@/components/ui/form";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { vehicleOptions } from "@/lib/fleet";
import { loadMaintenance } from "@/lib/maintenance-query";
import { can } from "@/lib/types";
import { MAINTENANCE_KINDS } from "@/lib/validation";

export async function generateMetadata() {
  return { title: (await getI18n()).t.maintenance.title };
}

export default async function MaintenancePage({ searchParams }: { searchParams: Promise<{ vehicle?: string; kind?: string; saved?: string }> }) {
  const sp = await searchParams;
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  const m = t.maintenance;
  const vehicles = await vehicleOptions(ctx);
  const vehicleId = vehicles.some((v) => v.id === sp.vehicle) ? sp.vehicle! : null;
  const kind = (MAINTENANCE_KINDS as readonly string[]).includes(sp.kind ?? "") ? sp.kind! : null;
  const { rows, error } = await loadMaintenance(ctx, { vehicleId, kind });
  const writer = can.writeFleet(ctx.role);

  return (
    <>
      <PageHeader sub={<SubNav group="logbook" />} title={m.title} description={t.simple.pageHelp.maintenance} actions={writer ? <ButtonLink href="/maintenance/new"><Plus className="h-4 w-4" />{m.add}</ButtonLink> : null} />
      <Flash saved={sp.saved} t={t} />
      {error ? <Notice tone="danger" className="mb-4">{t.errors.generic}</Notice> : null}
      <form className="mb-4 flex flex-col gap-2 sm:flex-row" role="search">
        <Select name="vehicle" defaultValue={vehicleId ?? ""} className="sm:w-64" aria-label={m.fields.vehicle}>
          <option value="">{m.allVehicles}</option>
          {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}{v.label ? ` — ${v.label}` : ""}</option>)}
        </Select>
        <Select name="kind" defaultValue={kind ?? ""} className="sm:w-56" aria-label={m.fields.kind}>
          <option value="">{m.allKinds}</option>
          {MAINTENANCE_KINDS.map((k) => <option key={k} value={k}>{t.maintenanceKinds[k]}</option>)}
        </Select>
        <Button type="submit" variant="secondary">{t.common.search}</Button>
      </form>
      <Card>
        {rows.length ? (
          <MaintenanceList rows={rows} t={t} locale={locale} currency={ctx.org.currency} showVehicle editable={writer} />
        ) : (
          <EmptyState icon={<Wrench className="h-5 w-5" />} title={vehicleId || kind ? m.emptyFiltered : m.empty}
            action={writer && vehicles.length ? <ButtonLink href="/maintenance/new"><Plus className="h-4 w-4" />{m.add}</ButtonLink> : null} />
        )}
      </Card>
    </>
  );
}
