import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { vehicleOptions } from "@/lib/fleet";
import { can } from "@/lib/types";
import { createExpense } from "../actions";
import { ExpenseForm } from "../expense-form";

export async function generateMetadata() {
  return { title: (await getI18n()).t.expenses.newTitle };
}

export default async function NewExpensePage({ searchParams }: { searchParams: Promise<{ vehicle?: string }> }) {
  const sp = await searchParams;
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) redirect("/expenses");
  const vehicles = await vehicleOptions(ctx);
  return (
    <div className="mx-auto max-w-[760px]">
      <PageHeader title={t.expenses.newTitle} />
      <ExpenseForm action={createExpense} vehicles={vehicles} defaults={{ vehicle_id: vehicles.some((v) => v.id === sp.vehicle) ? sp.vehicle : null }} cancelHref="/expenses" />
    </div>
  );
}
