import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { getAppContext, subscriptionIsActive } from "@/lib/context";
import { hasFeature } from "@/lib/features";
import { can, type Vehicle } from "@/lib/types";
import { createVehicle } from "../actions";
import { VehicleForm } from "../vehicle-form";

export async function generateMetadata() {
  return { title: (await getI18n()).t.vehicles.newTitle };
}

export default async function NewVehiclePage({ searchParams }: { searchParams: Promise<{ scan?: string }> }) {
  const { t } = await getI18n();
  const { supabase, org, role, subscription } = await getAppContext();
  if (!can.writeFleet(role)) redirect("/vehicles");

  const { count } = await supabase.from("vehicles").select("id", { count: "exact", head: true }).eq("organization_id", org.id).is("archived_at", null);
  const limit = subscription?.plan?.vehicle_limit ?? 0;
  const full = (count ?? 0) >= limit;
  const inactive = !subscriptionIsActive(subscription);

  // Pre-fill from an AutoScan session (plate confirmed by the user + authorized lookup data only).
  const scanId = (await searchParams).scan;
  let initial: Partial<Vehicle> | undefined;
  if (scanId && /^[0-9a-f-]{36}$/.test(scanId)) {
    const { data: scan } = await supabase.from("scan_history").select("plate_confirmed, plate_detected, lookup_data").eq("id", scanId).eq("organization_id", org.id).maybeSingle();
    if (scan) initial = { plate: scan.plate_confirmed ?? scan.plate_detected ?? "", ...((scan.lookup_data as Partial<Vehicle> | null) ?? {}), status: "active" };
  }
  const driversEnabled = hasFeature(subscription, "drivers");
  const { data: drivers } = driversEnabled ? await supabase.from("drivers").select("id, full_name").eq("organization_id", org.id).order("full_name") : { data: [] };

  return (
    <div className="mx-auto max-w-[960px]">
      <PageHeader
        back={<Link href="/vehicles" className="mb-2 inline-flex items-center gap-1 text-[13px] font-medium text-mute hover:text-ink"><ArrowLeft className="h-4 w-4" />{t.nav.vehicles}</Link>}
        title={t.vehicles.newTitle}
        description={fmt(t.vehicles.subtitle, { count: count ?? 0, limit })}
      />
      {inactive ? (
        <Notice tone="warning" className="mb-6">{t.billing.trialExpired}</Notice>
      ) : full ? (
        <Notice tone="warning" className="mb-6">{t.errors.vehicleQuota} <Link href="/billing" className="font-semibold underline">{t.nav.billing}</Link></Notice>
      ) : null}
      <VehicleForm action={createVehicle} cancelHref="/vehicles" vehicle={initial} scanId={initial ? scanId : undefined} drivers={drivers ?? []} driversEnabled={driversEnabled} />
    </div>
  );
}
