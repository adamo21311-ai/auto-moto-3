"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LOCALE_COOKIE } from "@/i18n/config";
import { getDictionaryFor } from "@/i18n/dictionaries";
import { getI18n } from "@/i18n/server";
import { getAppContext, ORG_COOKIE } from "@/lib/context";
import { authErrorMessage, dbErrorMessage } from "@/lib/errors";
import { can, type ActionState } from "@/lib/types";
import { fieldErrors, formToObject, organizationSettingsSchema, passwordSchema, profileSchema } from "@/lib/validation";

export async function updateProfile(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  const parsed = profileSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t) };
  const { error } = await ctx.supabase.from("profiles").update({ ...parsed.data, email_notifications: formData.get("email_notifications") === "on" }).eq("id", ctx.user.id);
  if (error) return { error: dbErrorMessage(error, t) };
  (await cookies()).set(LOCALE_COOKIE, parsed.data.locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
  return { ok: true, message: getDictionaryFor(parsed.data.locale).settings.profileSaved };
}

export async function changePassword(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  const parsed = passwordSchema.safeParse(formData.get("password"));
  if (!parsed.success) return { error: t.errors.weakPassword, fieldErrors: { password: t.errors.weakPassword } };
  const { error } = await ctx.supabase.auth.updateUser({ password: parsed.data });
  if (error) return { error: authErrorMessage(error, t) };
  return { ok: true, message: t.settings.passwordChanged };
}

export async function updateOrganization(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.admin(ctx.role)) return { error: t.errors.forbidden };
  const parsed = organizationSettingsSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t) };
  const { error } = await ctx.supabase.from("organizations").update(parsed.data).eq("id", ctx.org.id);
  if (error) return { error: dbErrorMessage(error, t) };
  revalidatePath("/", "layout");
  return { ok: true, message: t.settings.organizationSaved };
}

export async function deleteOrganization(confirmName: string): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.owner(ctx.role)) return { error: t.errors.forbidden };
  if (confirmName.trim() !== ctx.org.name) return { error: t.errors.confirmMismatch };

  // Remove stored files first (they are not covered by the database cascade).
  for (const bucket of ["vehicle-photos", "documents"]) {
    const { data: folders } = await ctx.supabase.storage.from(bucket).list(ctx.org.id, { limit: 1000 });
    for (const folder of folders ?? []) {
      const prefix = `${ctx.org.id}/${folder.name}`;
      const { data: files } = await ctx.supabase.storage.from(bucket).list(prefix, { limit: 1000 });
      if (files?.length) await ctx.supabase.storage.from(bucket).remove(files.map((f) => `${prefix}/${f.name}`));
    }
  }
  const { error, count } = await ctx.supabase.from("organizations").delete({ count: "exact" }).eq("id", ctx.org.id);
  if (error) return { error: dbErrorMessage(error, t) };
  if (!count) return { error: t.errors.forbidden };
  (await cookies()).delete(ORG_COOKIE);
  redirect("/dashboard");
}
