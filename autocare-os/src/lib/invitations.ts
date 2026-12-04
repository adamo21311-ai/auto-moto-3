import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
import type { AppContext } from "@/lib/context";
import { escapeHtml, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { dbErrorMessage } from "@/lib/errors";
import type { ActionState, MemberRole } from "@/lib/types";

/** Creates an invitation (RLS decides who may) and e-mails the link; falls back to a link to share by hand. */
export async function createInvitation(ctx: AppContext, t: Dictionary, email: string, role: MemberRole, driverId: string | null = null): Promise<ActionState> {
  const token = randomBytes(32).toString("base64url");
  const { error } = await ctx.supabase.from("organization_invitations").insert({
    organization_id: ctx.org.id,
    email,
    role,
    driver_id: driverId,
    token_hash: createHash("sha256").update(token).digest("hex"),
    invited_by: ctx.user.id,
  });
  if (error) return { error: dbErrorMessage(error, t) };

  const link = `${env.appUrl}/invite/${token}`;
  const body = fmt(t.invite.body, { org: ctx.org.name, role: t.roles[role].toLowerCase() });
  const { sent } = await sendEmail({
    to: email,
    subject: `${t.brand.name} — ${ctx.org.name}`,
    text: `${body}\n\n${link}`,
    html: `<p>${escapeHtml(body)}</p><p><a href="${escapeHtml(link)}">${escapeHtml(t.invite.accept)}</a></p>`,
  });
  return sent
    ? { ok: true, message: fmt(t.team.inviteEmailed, { email }) }
    : { ok: true, message: fmt(t.team.inviteLinkManual, { email }), data: { link } };
}
