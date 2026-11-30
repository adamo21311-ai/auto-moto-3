"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { dbErrorMessage } from "@/lib/errors";
import { can, type ActionState } from "@/lib/types";
import { expenseSchema, fieldErrors, formToObject } from "@/lib/validation";

function keep(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") out[k] = v;
  return out;
}

async function save(id: string | null, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const parsed = expenseSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t), data: keep(formData) };

  if (id) {
    // Expenses mirrored from a work order are edited from the work order itself.
    const { data: current } = await ctx.supabase.from("expenses").select("maintenance_record_id").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
    if (!current) return { error: t.errors.notFound };
    if (current.maintenance_record_id) return { error: t.expenses.linked };
  }
  const row = { ...parsed.data, currency: ctx.org.currency };
  const res = id
    ? await ctx.supabase.from("expenses").update(row).eq("id", id).eq("organization_id", ctx.org.id)
    : await ctx.supabase.from("expenses").insert({ ...row, organization_id: ctx.org.id, created_by: ctx.user.id });
  if (res.error) return { error: dbErrorMessage(res.error, t), data: keep(formData) };
  revalidatePath("/expenses");
  redirect(`/expenses?saved=${id ? "expense_updated" : "expense_created"}`);
}

export async function createExpense(_: ActionState, formData: FormData) {
  return save(null, formData);
}
export async function updateExpense(id: string, _: ActionState, formData: FormData) {
  return save(id, formData);
}

export async function deleteExpense(id: string): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const { error, count } = await ctx.supabase.from("expenses").delete({ count: "exact" }).eq("id", id).eq("organization_id", ctx.org.id).is("maintenance_record_id", null);
  if (error) return { error: dbErrorMessage(error, t) };
  if (!count) return { error: t.expenses.linked };
  revalidatePath("/expenses");
  redirect("/expenses?saved=expense_deleted");
}
