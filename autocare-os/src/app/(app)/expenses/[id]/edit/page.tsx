import { Trash2 } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/client";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { vehicleOptions } from "@/lib/fleet";
import { can } from "@/lib/types";
import { deleteExpense, updateExpense } from "../../actions";
import { ExpenseForm, type ExpenseDefaults } from "../../expense-form";

export async function generateMetadata() {
  return { title: (await getI18n()).t.expenses.editTitle };
}

export default async function EditExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) redirect("/expenses");
  const { data } = await ctx.supabase.from("expenses").select("id, vehicle_id, category, amount, spent_at, description, maintenance_record_id").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!data) notFound();
  if (data.maintenance_record_id) redirect(`/maintenance/${data.maintenance_record_id}/edit`);
  const vehicles = await vehicleOptions(ctx);
  return (
    <div className="mx-auto max-w-[760px]">
      <PageHeader title={t.expenses.editTitle} actions={<ConfirmAction action={deleteExpense.bind(null, id)} label={t.common.delete} message={t.expenses.confirmDelete} variant="ghost" icon={<Trash2 className="h-4 w-4" />} />} />
      <ExpenseForm action={updateExpense.bind(null, id)} vehicles={vehicles} defaults={data as ExpenseDefaults} cancelHref="/expenses" />
    </div>
  );
}
