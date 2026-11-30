import { Trash2 } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { Card, PageHeader } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/client";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { can } from "@/lib/types";
import { deleteDriver, updateDriver } from "../actions";
import { DriverForm } from "../driver-form";

export default async function EditDriverPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) redirect("/drivers");
  const { data } = await ctx.supabase.from("drivers").select("full_name, email, phone, license_number, license_expires_at, notes").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!data) notFound();
  return (
    <div className="mx-auto max-w-[760px]">
      <PageHeader title={t.drivers.editTitle} actions={<ConfirmAction action={deleteDriver.bind(null, id)} label={t.common.delete} message={t.drivers.confirmDelete} variant="ghost" icon={<Trash2 className="h-4 w-4" />} />} />
      <Card className="p-5"><DriverForm action={updateDriver.bind(null, id)} defaults={data} submitLabel={t.common.save} /></Card>
    </div>
  );
}
