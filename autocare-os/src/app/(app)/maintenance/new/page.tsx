import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { vehicleOptions } from "@/lib/fleet";
import { can } from "@/lib/types";
import { createMaintenance } from "../actions";
import { MaintenanceForm } from "../maintenance-form";

export async function generateMetadata() {
  return { title: (await getI18n()).t.maintenance.newTitle };
}

export default async function NewMaintenancePage({ searchParams }: { searchParams: Promise<{ vehicle?: string; kind?: string }> }) {
  const sp = await searchParams;
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) redirect("/maintenance");
  const vehicles = await vehicleOptions(ctx);
  const fromVehicle = vehicles.some((v) => v.id === sp.vehicle) ? sp.vehicle : undefined;
  const back = fromVehicle ? `/vehicles/${fromVehicle}?tab=${sp.kind === "repair" ? "repairs" : "maintenance"}` : "/maintenance";
  return (
    <div className="mx-auto max-w-[860px]">
      <PageHeader back={<Link href={back} className="mb-2 inline-flex items-center gap-1 text-[13px] font-medium text-mute hover:text-ink"><ArrowLeft className="h-4 w-4" />{t.common.back}</Link>} title={t.maintenance.newTitle} />
      {vehicles.length === 0 ? (
        <Notice tone="info">{t.maintenance.noVehicles} <Link href="/vehicles/new" className="font-semibold underline">{t.vehicles.add}</Link></Notice>
      ) : (
        <MaintenanceForm action={createMaintenance} vehicles={vehicles} defaults={{ vehicle_id: fromVehicle, kind: sp.kind === "repair" ? "repair" : undefined }} cancelHref={back} returnTo={fromVehicle ? back : undefined} />
      )}
    </div>
  );
}
