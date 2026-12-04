"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { dbErrorMessage } from "@/lib/errors";
import { can, type ActionState } from "@/lib/types";
import { createInvitation } from "@/lib/invitations";
import { driverSchema, emailSchema, fieldErrors, formToObject } from "@/lib/validation";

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

/** Invites a driver to the app as a "driver" member linked to this driver profile. */
export async function inviteDriver(driverId: string, _: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: { email: t.validation.email } };
  const { data: driver } = await ctx.supabase.from("drivers").select("id, user_id").eq("id", driverId).eq("organization_id", ctx.org.id).maybeSingle();
  if (!driver) return { error: t.errors.notFound };
  if (driver.user_id) return { error: t.errors.forbidden };
  // One pending invitation per driver: replace the previous one.
  await ctx.supabase.from("organization_invitations").delete().eq("organization_id", ctx.org.id).eq("driver_id", driverId).is("accepted_at", null);
  const result = await createInvitation(ctx, t, parsed.data, "driver", driverId);
  revalidatePath(`/drivers/${driverId}`);
  return result;
}

export async function revokeDriverInvitation(driverId: string): Promise<ActionState> {
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return {};
  await ctx.supabase.from("organization_invitations").delete().eq("organization_id", ctx.org.id).eq("driver_id", driverId).is("accepted_at", null);
  revalidatePath(`/drivers/${driverId}`);
  return { ok: true };
}
