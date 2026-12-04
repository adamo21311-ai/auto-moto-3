"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getAppContext, ORG_COOKIE } from "@/lib/context";
import { dbErrorMessage } from "@/lib/errors";
import { createInvitation } from "@/lib/invitations";
import { can, MEMBER_ROLES, type ActionState, type MemberRole } from "@/lib/types";
import { fieldErrors, formToObject, inviteSchema } from "@/lib/validation";

export async function inviteMember(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.admin(ctx.role)) return { error: t.errors.forbidden };
  const parsed = inviteSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t) };

  // Quick pre-check for a clear message; the database enforces the limit again on acceptance.
  const plan = ctx.subscription?.plan;
  const [{ count: members }, { count: pending }] = await Promise.all([
    ctx.supabase.from("organization_members").select("user_id", { count: "exact", head: true }).eq("organization_id", ctx.org.id).neq("role", "driver"),
    ctx.supabase.from("organization_invitations").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id).neq("role", "driver").is("accepted_at", null).gt("expires_at", new Date().toISOString()),
  ]);
  if (plan && (members ?? 0) + (pending ?? 0) >= plan.member_limit) return { error: t.errors.memberQuota };

  const result = await createInvitation(ctx, t, parsed.data.email, parsed.data.role as MemberRole);
  revalidatePath("/team");
  return result;
}

export async function revokeInvitation(id: string) {
  const ctx = await getAppContext();
  if (!can.admin(ctx.role)) return;
  await ctx.supabase.from("organization_invitations").delete().eq("id", id).eq("organization_id", ctx.org.id);
  revalidatePath("/team");
}

export async function changeRole(userId: string, role: string): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.admin(ctx.role) || !MEMBER_ROLES.includes(role as MemberRole) || role === "driver") return { error: t.errors.forbidden };
  const { error, count } = await ctx.supabase
    .from("organization_members").update({ role }, { count: "exact" }).eq("organization_id", ctx.org.id).eq("user_id", userId);
  if (error) return { error: dbErrorMessage(error, t) };
  if (!count) return { error: t.errors.forbidden };
  revalidatePath("/team");
  return { ok: true };
}

export async function removeMember(userId: string): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  const self = userId === ctx.user.id;
  if (!self && !can.admin(ctx.role)) return { error: t.errors.forbidden };
  const { error, count } = await ctx.supabase
    .from("organization_members").delete({ count: "exact" }).eq("organization_id", ctx.org.id).eq("user_id", userId);
  if (error) return { error: dbErrorMessage(error, t) };
  if (!count) return { error: t.errors.forbidden };
  if (self) {
    (await cookies()).delete(ORG_COOKIE);
    redirect("/dashboard");
  }
  revalidatePath("/team");
  return { ok: true };
}
