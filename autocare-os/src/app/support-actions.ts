"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { ORG_COOKIE } from "@/lib/context";
import { escapeHtml, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { dbErrorMessage } from "@/lib/errors";
import { logError } from "@/lib/monitoring";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/types";
import { emailSchema, fieldErrors, formToObject } from "@/lib/validation";

const ticketSchema = z.object({
  email: emailSchema.optional(),
  name: z.string().trim().max(120).optional(),
  category: z.enum(["question", "bug", "billing", "data", "other"]),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(5000),
  website: z.string().max(0).optional(), // honeypot: must stay empty
});

/** Contact page and in-app support. The database rate-limits and, for signed-in users, uses their account e-mail. */
export async function submitSupportTicket(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const raw = formToObject(formData);
  const keep = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const parsed = ticketSchema.safeParse({ ...raw, email: user ? undefined : raw.email });
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t), data: keep };
  if (!user && !parsed.data.email) return { error: t.errors.invalidForm, fieldErrors: { email: t.validation.required }, data: keep };

  const orgId = user ? (await cookies()).get(ORG_COOKIE)?.value ?? null : null;
  const { data: id, error } = await supabase.rpc("create_support_ticket", {
    p_email: parsed.data.email ?? user?.email ?? "",
    p_name: parsed.data.name ?? null,
    p_category: parsed.data.category,
    p_subject: parsed.data.subject,
    p_message: parsed.data.message,
    p_org: orgId && /^[0-9a-f-]{36}$/.test(orgId) ? orgId : null,
  });
  if (error) {
    if (!error.message.includes("RATE_LIMITED")) await logError("support:create", error, { userId: user?.id });
    return { error: dbErrorMessage(error, t), data: keep };
  }

  // Tell the support team (best effort; the ticket is already saved and visible in /admin/support).
  const to = process.env.SUPPORT_EMAIL;
  if (to) {
    const from = parsed.data.email ?? user?.email ?? "";
    await sendEmail({
      to,
      subject: fmt(t.xSupport.emailSubject, { subject: parsed.data.subject }),
      text: `${from}\n${t.xSupport.categories[parsed.data.category]}\n\n${parsed.data.message}\n\n${env.appUrl}/admin/support?ticket=${id}`,
      html: `<p><strong>${escapeHtml(from)}</strong> — ${escapeHtml(t.xSupport.categories[parsed.data.category])}</p><p style="white-space:pre-wrap">${escapeHtml(parsed.data.message)}</p><p><a href="${env.appUrl}/admin/support?ticket=${id}">${env.appUrl}/admin/support</a></p>`,
    }).catch(() => undefined);
  }
  revalidatePath("/support");
  return { ok: true, message: t.xSupport.sent };
}
