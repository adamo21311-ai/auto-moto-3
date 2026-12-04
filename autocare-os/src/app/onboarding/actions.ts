"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { ORG_COOKIE, requireUser } from "@/lib/context";
import { dbErrorMessage } from "@/lib/errors";
import { homePath } from "@/lib/safe-redirect";
import type { ActionState } from "@/lib/types";
import { fieldErrors, formToObject, organizationSchema } from "@/lib/validation";

const orgCookie = { path: "/", httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365 };

export async function createOrganization(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t, locale } = await getI18n();
  const { supabase } = await requireUser();
  const parsed = organizationSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t) };

  const { data, error } = await supabase.rpc("create_organization", {
    p_name: parsed.data.name,
    p_account_type: parsed.data.account_type,
    p_currency: "EUR",
    p_locale: locale,
  });
  if (error) return { error: dbErrorMessage(error, t) };
  (await cookies()).set(ORG_COOKIE, String(data), orgCookie);
  redirect("/dashboard");
}

export async function acceptInvitation(token: string): Promise<ActionState> {
  const { t } = await getI18n();
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error) return { error: dbErrorMessage(error, t) };
  (await cookies()).set(ORG_COOKIE, String(data), orgCookie);
  redirect(await homePath(supabase, user.id, String(data)));
}
