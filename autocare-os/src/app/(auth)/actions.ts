"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getI18n } from "@/i18n/server";
import { env, isSupabaseConfigured } from "@/lib/env";
import { authErrorMessage } from "@/lib/errors";
import { cookies } from "next/headers";
import { ORG_COOKIE } from "@/lib/context";
import { homePath, safeNext } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/types";
import { emailSchema, fieldErrors, formToObject, loginSchema, passwordSchema, signupSchema } from "@/lib/validation";

async function guard() {
  const i18n = await getI18n();
  if (!isSupabaseConfigured) return { ...i18n, blocked: { error: i18n.t.auth.notConfiguredTitle } as ActionState };
  return { ...i18n, blocked: null };
}

export async function login(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t, blocked } = await guard();
  if (blocked) return blocked;
  const parsed = loginSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t) };

  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: authErrorMessage(error, t), data: { email: parsed.data.email } };
  const next = safeNext(formData.get("next"));
  redirect(next === "/dashboard" ? await homePath(supabase, auth.user.id, (await cookies()).get(ORG_COOKIE)?.value) : next);
}

export async function signup(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t, locale, blocked } = await guard();
  if (blocked) return blocked;
  const raw = formToObject(formData);
  const invite = typeof raw.invite === "string" && raw.invite ? raw.invite : null;
  // Invited users join an existing organization, so they do not create one.
  const schema = invite ? signupSchema.omit({ account_type: true, organization_name: true }) : signupSchema;
  const parsed = schema.safeParse(raw);
  const keep = { email: String(raw.email ?? ""), full_name: String(raw.full_name ?? ""), organization_name: String(raw.organization_name ?? "") };
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t), data: keep };
  if (raw.accept_terms !== "on") return { error: t.consent.required, fieldErrors: { accept_terms: t.consent.required }, data: keep };

  const data = parsed.data as z.infer<typeof signupSchema>;
  const next = invite ? `/invite/${encodeURIComponent(invite)}` : "/dashboard";
  const supabase = await createClient();
  const { data: result, error } = await supabase.auth.signUp({
    email: data.email,
    password: data.password,
    options: {
      emailRedirectTo: `${env.appUrl}/auth/callback?next=${encodeURIComponent(next)}`,
      data: {
        full_name: data.full_name,
        locale,
        terms_accepted_at: new Date().toISOString(),
        ...(invite ? {} : { organization_name: data.organization_name, account_type: data.account_type }),
      },
    },
  });
  if (error) return { error: authErrorMessage(error, t), data: keep };
  // Supabase hides existing accounts behind a fake success with no identities.
  if (result.user && result.user.identities?.length === 0) return { error: t.errors.userExists, data: keep };
  if (result.session) redirect(next);
  return { ok: true, message: "check-email", data: { email: data.email } };
}

export async function forgotPassword(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t, blocked } = await guard();
  if (blocked) return blocked;
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: { email: t.validation.email } };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${env.appUrl}/auth/callback?next=/reset-password`,
  });
  if (error && error.status === 429) return { error: t.errors.rateLimited };
  if (error) console.error("[auth] reset", error.message);
  // Same answer whether or not the account exists.
  return { ok: true, message: t.auth.forgotSent };
}

export async function resetPassword(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t, blocked } = await guard();
  if (blocked) return blocked;
  const parsed = passwordSchema.safeParse(formData.get("password"));
  if (!parsed.success) return { error: t.errors.weakPassword, fieldErrors: { password: t.errors.weakPassword } };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { error: authErrorMessage(error, t) };
  redirect("/dashboard");
}
