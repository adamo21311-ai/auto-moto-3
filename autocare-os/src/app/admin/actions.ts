"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDictionaryFor } from "@/i18n/dictionaries";
import { isLocale } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import { escapeHtml, sendEmail } from "@/lib/email";
import { logError } from "@/lib/monitoring";
import { requirePlatformAdmin } from "@/lib/platform-admin";

const uuid = z.string().uuid();

/** Suspend or reactivate a company. Suspension keeps the data but blocks every write (RLS) and shows a notice. */
export async function setOrganizationDisabled(orgId: string, disable: boolean, formData: FormData) {
  const { user, admin } = await requirePlatformAdmin();
  if (!admin || !uuid.safeParse(orgId).success) redirect("/admin/organizations?error=1");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 500) || null;
  const { error } = await admin.from("organizations")
    .update(disable ? { disabled_at: new Date().toISOString(), disabled_reason: reason } : { disabled_at: null, disabled_reason: null })
    .eq("id", orgId);
  if (error) {
    await logError("admin:suspend", error, { userId: user.id, orgId });
    redirect("/admin/organizations?error=1");
  }
  await admin.from("audit_logs").insert({
    organization_id: orgId, actor_id: user.id, action: disable ? "suspended" : "reactivated", entity: "organizations", entity_id: orgId,
    changes: disable ? { reason } : null,
  });
  revalidatePath("/admin", "layout");
  redirect(`/admin/organizations?saved=1&q=${encodeURIComponent(String(formData.get("q") ?? ""))}`);
}

const replySchema = z.object({
  reply: z.string().trim().max(5000),
  status: z.enum(["open", "in_progress", "closed"]),
});

/** Answer a support request: stored on the ticket (visible in the user's support page) and e-mailed. */
export async function answerTicket(ticketId: string, formData: FormData) {
  const { user, admin } = await requirePlatformAdmin();
  const parsed = replySchema.safeParse({ reply: formData.get("reply") ?? "", status: formData.get("status") });
  if (!admin || !uuid.safeParse(ticketId).success || !parsed.success) redirect("/admin/support?error=1");
  const { reply, status } = parsed.data;
  const { data: ticket } = await admin.from("support_tickets").select("email, subject, user_id, admin_reply").eq("id", ticketId).maybeSingle();
  if (!ticket) redirect("/admin/support?error=1");
  const newReply = reply && reply !== ticket.admin_reply ? reply : null;
  const { error } = await admin.from("support_tickets").update({
    status,
    ...(newReply ? { admin_reply: newReply, replied_at: new Date().toISOString() } : {}),
    updated_at: new Date().toISOString(),
  }).eq("id", ticketId);
  if (error) {
    await logError("admin:ticket", error, { userId: user.id, details: { ticketId } });
    redirect("/admin/support?error=1");
  }
  let emailed = false;
  if (newReply) {
    let locale: "fr" | "en" = "fr";
    if (ticket.user_id) {
      const { data: p } = await admin.from("profiles").select("locale").eq("id", ticket.user_id).maybeSingle();
      if (isLocale(p?.locale)) locale = p.locale;
    }
    const t = getDictionaryFor(locale);
    const intro = fmt(t.xSupport.replyIntro, { subject: ticket.subject });
    ({ sent: emailed } = await sendEmail({
      to: ticket.email,
      subject: fmt(t.xSupport.replySubject, { subject: ticket.subject }),
      text: `${intro}\n\n${newReply}`,
      html: `<p>${escapeHtml(intro)}</p><blockquote style="border-left:3px solid #1f5cff;padding-left:12px;white-space:pre-line">${escapeHtml(newReply)}</blockquote>`,
    }));
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/support?saved=${emailed ? "emailed" : "1"}`);
}
