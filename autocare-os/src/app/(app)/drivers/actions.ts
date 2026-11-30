"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { dbErrorMessage } from "@/lib/errors";
import { can, type ActionState } from "@/lib/types";
import { driverSchema, fieldErrors, formToObject } from "@/lib/validation";

async function save(id: string | null, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const raw = formToObject(formData);
  const keep = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const parsed = driverSchema.safeParse(raw);
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t), data: keep };
  const res = id
    ? await ctx.supabase.from("drivers").update(parsed.data).eq("id", id).eq("organization_id", ctx.org.id)
    : await ctx.supabase.from("drivers").insert({ ...parsed.data, organization_id: ctx.org.id });
  if (res.error) return { error: dbErrorMessage(res.error, t), data: keep };
  revalidatePath("/drivers");
  redirect(`/drivers?saved=${id ? "driver_updated" : "driver_created"}`);
}

export async function createDriver(_: ActionState, formData: FormData) {
  return save(null, formData);
}
export async function updateDriver(id: string, _: ActionState, formData: FormData) {
  return save(id, formData);
}
export async function deleteDriver(id: string): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const { error } = await ctx.supabase.from("drivers").delete().eq("id", id).eq("organization_id", ctx.org.id);
  if (error) return { error: dbErrorMessage(error, t) };
  revalidatePath("/drivers");
  redirect("/drivers?saved=driver_deleted");
}
