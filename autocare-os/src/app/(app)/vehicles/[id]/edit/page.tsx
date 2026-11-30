import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { PHOTO_BUCKET, signedUrls } from "@/lib/storage";
import { hasFeature } from "@/lib/features";
import { can, type Vehicle } from "@/lib/types";
import { updateVehicle } from "../../actions";
import { VehicleForm } from "../../vehicle-form";

export async function generateMetadata() {
  return { title: (await getI18n()).t.vehicles.editTitle };
}

export default async function EditVehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t } = await getI18n();
  const { supabase, org, role, subscription } = await getAppContext();
  if (!can.writeFleet(role)) redirect(`/vehicles/${id}`);

  const { data } = await supabase.from("vehicles").select("*").eq("id", id).eq("organization_id", org.id).maybeSingle();
  if (!data) notFound();
  const vehicle = data as Vehicle;
  const urls = await signedUrls(supabase, PHOTO_BUCKET, [vehicle.photo_path]);
  const driversEnabled = hasFeature(subscription, "drivers");
  const { data: drivers } = driversEnabled ? await supabase.from("drivers").select("id, full_name").eq("organization_id", org.id).order("full_name") : { data: [] };

  return (
    <div className="mx-auto max-w-[960px]">
      <PageHeader
        back={<Link href={`/vehicles/${id}`} className="mb-2 inline-flex items-center gap-1 text-[13px] font-medium text-mute hover:text-ink"><ArrowLeft className="h-4 w-4" /><span className="plate text-[11px]">{vehicle.plate}</span></Link>}
        title={t.vehicles.editTitle}
      />
      <VehicleForm action={updateVehicle.bind(null, id)} vehicle={vehicle} photoUrl={vehicle.photo_path ? urls[vehicle.photo_path] : null} cancelHref={`/vehicles/${id}`} drivers={drivers ?? []} driversEnabled={driversEnabled} />
    </div>
  );
}
