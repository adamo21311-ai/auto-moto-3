import { Trash2 } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { Card, PageHeader } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/client";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { can } from "@/lib/types";
import { deleteDriver, updateDriver } from "../actions";
import { DriverAccessCard } from "../access-card";
import { DriverForm } from "../driver-form";

export default async function EditDriverPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) redirect("/drivers");
  const { data: row } = await ctx.supabase.from("drivers").select("full_name, email, phone, license_number, license_expires_at, notes, user_id").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!row) notFound();
  const { user_id: linkedUser, ...data } = row;
  const [{ data: linked }, { data: invite }, { data: vehicles }] = await Promise.all([
    linkedUser ? ctx.supabase.from("profiles").select("email").eq("id", linkedUser).maybeSingle() : Promise.resolve({ data: null }),
    ctx.supabase.from("organization_invitations").select("email").eq("organization_id", ctx.org.id).eq("driver_id", id).is("accepted_at", null).gt("expires_at", new Date().toISOString()).maybeSingle(),
    ctx.supabase.from("vehicles").select("plate").eq("organization_id", ctx.org.id).eq("driver_id", id).is("archived_at", null).order("plate"),
  ]);
  return (
    <div className="mx-auto max-w-[760px]">
      <PageHeader title={t.drivers.editTitle} actions={<ConfirmAction action={deleteDriver.bind(null, id)} label={t.common.delete} message={t.drivers.confirmDelete} variant="ghost" icon={<Trash2 className="h-4 w-4" />} />} />
      <div className="flex flex-col gap-5">
        <Card className="p-5"><DriverForm action={updateDriver.bind(null, id)} defaults={data} submitLabel={t.common.save} /></Card>
        <Card className="p-5">
          <DriverAccessCard driverId={id} linkedEmail={linkedUser ? (linked?.email ?? "—") : null} pendingEmail={invite?.email ?? null} defaultEmail={data.email} vehicles={(vehicles ?? []).map((v) => v.plate)} />
        </Card>
      </div>
    </div>
  );
}
