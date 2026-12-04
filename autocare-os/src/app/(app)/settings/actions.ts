"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LOCALE_COOKIE } from "@/i18n/config";
import { getDictionaryFor } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { getAppContext, ORG_COOKIE } from "@/lib/context";
import { authErrorMessage, dbErrorMessage } from "@/lib/errors";
import { NOTIFICATION_TYPES } from "@/lib/notifications";
import { createAdminClient } from "@/lib/supabase/admin";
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

/** GDPR erasure: deletes the account and the organizations where the user is alone. */
export async function deleteAccount(confirmation: string): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!["SUPPRIMER", "DELETE"].includes(confirmation.trim().toUpperCase())) return { error: t.errors.confirmMismatch };
  const admin = createAdminClient();
  if (!admin) return { error: t.myData.deleteUnavailable };

  const { data: mine } = await admin.from("organization_members").select("organization_id, role, organization:organizations(name)").eq("user_id", ctx.user.id);
  const toDelete: string[] = [];
  for (const m of (mine ?? []) as unknown as Array<{ organization_id: string; role: string; organization: { name: string } }>) {
    const { data: members } = await admin.from("organization_members").select("user_id, role").eq("organization_id", m.organization_id);
    const others = (members ?? []).filter((x) => x.user_id !== ctx.user.id);
    if (others.length === 0) toDelete.push(m.organization_id);
    else if (m.role === "owner" && !others.some((x) => x.role === "owner")) return { error: fmt(t.myData.deleteBlocked, { org: m.organization.name }) };
  }

  for (const orgId of toDelete) {
    for (const bucket of ["vehicle-photos", "documents"]) {
      const { data: folders } = await admin.storage.from(bucket).list(orgId, { limit: 1000 });
      for (const folder of folders ?? []) {
        const prefix = `${orgId}/${folder.name}`;
        const { data: files } = await admin.storage.from(bucket).list(prefix, { limit: 1000 });
        // nested folders (e.g. reports/<token>/…)
        for (const f of files ?? []) {
          if (f.id === null) {
            const { data: nested } = await admin.storage.from(bucket).list(`${prefix}/${f.name}`, { limit: 1000 });
            if (nested?.length) await admin.storage.from(bucket).remove(nested.map((n) => `${prefix}/${f.name}/${n.name}`));
          }
        }
        if (files?.length) await admin.storage.from(bucket).remove(files.filter((f) => f.id !== null).map((f) => `${prefix}/${f.name}`));
      }
    }
    const { error } = await admin.from("organizations").delete().eq("id", orgId);
    if (error) return { error: t.errors.generic };
  }
  const { error } = await admin.auth.admin.deleteUser(ctx.user.id);
  if (error) {
    console.error("[gdpr] delete user", error.message);
    return { error: t.errors.generic };
  }
  await ctx.supabase.auth.signOut();
  (await cookies()).delete(ORG_COOKIE);
  redirect("/login?deleted=1");
}

/** Per-type notification preferences: an unchecked box mutes that type for that channel. */
export async function saveNotificationPrefs(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  const off = (channel: "app" | "email") => NOTIFICATION_TYPES.filter((type) => formData.get(`${channel}:${type}`) !== "on");
  const { error } = await ctx.supabase.from("profiles")
    .update({ notification_prefs: { app_off: off("app"), email_off: off("email") } })
    .eq("id", ctx.user.id);
  if (error) return { error: dbErrorMessage(error, t) };
  revalidatePath("/", "layout");
  return { ok: true, message: t.xPrefs.saved };
}
