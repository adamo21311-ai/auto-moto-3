import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getDictionaryFor } from "@/i18n/dictionaries";
import { isLocale } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import { escapeHtml, isEmailConfigured, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { mutedTypes, renderNotification, type NotificationRow } from "@/lib/notifications";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  if (!secret) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Daily job (Vercel Cron or any scheduler): generates due-date / expiry / spending notifications,
 * then e-mails the unsent ones to the people who should see them.
 */
export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY missing" }, { status: 500 });

  const { data: created, error: genError } = await admin.rpc("generate_scheduled_notifications");
  if (genError) return NextResponse.json({ error: genError.message }, { status: 500 });
  if (!isEmailConfigured()) return NextResponse.json({ created, emailed: 0, email: "not configured" });

  const since = new Date(Date.now() - 3 * 86400000).toISOString();
  const { data: pending } = await admin
    .from("notifications").select("id, organization_id, user_id, type, title, body, link, read_at, created_at")
    .is("emailed_at", null).is("read_at", null).gte("created_at", since).order("created_at").limit(2000);
  if (!pending?.length) return NextResponse.json({ created, emailed: 0 });

  const orgIds = [...new Set(pending.map((n) => n.organization_id))];
  const [{ data: orgs }, { data: members }] = await Promise.all([
    admin.from("organizations").select("id, name, currency, locale").in("id", orgIds),
    admin.from("organization_members").select("organization_id, user_id, role").in("organization_id", orgIds),
  ]);
  const userIds = [...new Set((members ?? []).map((m) => m.user_id))];
  const { data: profiles } = await admin.from("profiles").select("id, email, locale, email_notifications, notification_prefs").in("id", userIds);
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const orgById = new Map((orgs ?? []).map((o) => [o.id, o]));

  // recipient (user, org) → notifications
  const batches = new Map<string, { userId: string; orgId: string; items: NotificationRow[] }>();
  for (const n of pending) {
    const recipients: string[] = n.user_id
      ? [n.user_id]
      : (members ?? []).filter((m) => m.organization_id === n.organization_id && m.role !== "viewer" && m.role !== "driver").map((m) => m.user_id);
    for (const userId of recipients) {
      const key = `${userId}:${n.organization_id}`;
      const batch = batches.get(key) ?? { userId, orgId: n.organization_id as string, items: [] as NotificationRow[] };
      batch.items.push(n as NotificationRow);
      batches.set(key, batch);
    }
  }

  let emailed = 0;
  for (const batch of batches.values()) {
    const profile = profileById.get(batch.userId);
    const org = orgById.get(batch.orgId);
    if (!profile?.email || !profile.email_notifications || !org) continue;
    const locale = isLocale(profile.locale) ? profile.locale : "fr";
    const t = getDictionaryFor(locale);
    const muted = mutedTypes(profile.notification_prefs, "email");
    const items = batch.items.filter((n) => !muted.includes(n.type));
    if (!items.length) continue;
    const lines = items.map((n) => ({ ...renderNotification(n, t, locale, org.currency), link: n.link ? `${env.appUrl}${n.link}` : env.appUrl }));
    const { sent } = await sendEmail({
      to: profile.email,
      subject: fmt(t.notifications.emailSubject, { count: lines.length }),
      text: [fmt(t.notifications.emailIntro, { org: org.name }), "", ...lines.map((l) => `• ${l.heading} — ${l.detail}\n  ${l.link}`), "", t.notifications.emailFooter].join("\n"),
      html: `<p>${escapeHtml(fmt(t.notifications.emailIntro, { org: org.name }))}</p><ul>${lines
        .map((l) => `<li><a href="${escapeHtml(l.link)}"><strong>${escapeHtml(l.heading)}</strong></a> — ${escapeHtml(l.detail)}</li>`)
        .join("")}</ul><p style="color:#667085;font-size:12px">${escapeHtml(t.notifications.emailFooter)}</p>`,
    });
    if (sent) emailed++;
  }
  await admin.from("notifications").update({ emailed_at: new Date().toISOString() }).in("id", pending.map((n) => n.id));
  return NextResponse.json({ created, emailed });
}
