import { ArrowLeft, Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/client";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { vehicleOptions } from "@/lib/fleet";
import { can } from "@/lib/types";
import { deleteMaintenance, updateMaintenance } from "../../actions";
import { MaintenanceForm, type MaintenanceDefaults } from "../../maintenance-form";

export async function generateMetadata() {
  return { title: (await getI18n()).t.maintenance.editTitle };
}

export default async function EditMaintenancePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) redirect("/maintenance");
  const { data } = await ctx.supabase
    .from("maintenance_records")
    .select("id, vehicle_id, kind, title, description, performed_at, mileage, cost, garage_name, next_due_date, next_due_mileage")
    .eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!data) notFound();
  const vehicles = await vehicleOptions(ctx);
  const back = `/vehicles/${data.vehicle_id}?tab=${data.kind === "repair" ? "repairs" : "maintenance"}`;
  return (
    <div className="mx-auto max-w-[860px]">
      <PageHeader
        back={<Link href={back} className="mb-2 inline-flex items-center gap-1 text-[13px] font-medium text-mute hover:text-ink"><ArrowLeft className="h-4 w-4" />{t.common.back}</Link>}
        title={t.maintenance.editTitle}
        actions={<ConfirmAction action={deleteMaintenance.bind(null, id)} label={t.common.delete} message={t.maintenance.confirmDelete} variant="ghost" icon={<Trash2 className="h-4 w-4" />} />}
      />
      <MaintenanceForm action={updateMaintenance.bind(null, id)} vehicles={vehicles} defaults={data as MaintenanceDefaults} cancelHref={back} returnTo={back} />
    </div>
  );
}
