import { Bell, CheckCheck } from "lucide-react";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/client";
import { EmptyState } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate } from "@/i18n/format";
import { getAppContext } from "@/lib/context";
import { mutedTypes, renderNotification, type NotificationRow } from "@/lib/notifications";
import { cn } from "@/lib/cn";
import { markAllRead } from "./actions";

export async function generateMetadata() {
  return { title: (await getI18n()).t.notifications.title };
}

export default async function NotificationsPage() {
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  const muted = mutedTypes(ctx.profile?.notification_prefs, "app");
  let query = ctx.supabase
    .from("notifications").select("id, type, title, body, link, read_at, created_at")
    .eq("organization_id", ctx.org.id).order("created_at", { ascending: false }).limit(200);
  if (muted.length) query = query.not("type", "in", `(${muted.join(",")})`);
  const { data } = await query;
  const rows = (data ?? []) as NotificationRow[];
  const unread = rows.filter((r) => !r.read_at).length;
  return (
    <div className="mx-auto max-w-[860px]">
      <PageHeader
        title={t.notifications.title}
        description={fmt(t.notifications.unread, { count: unread })}
        actions={unread ? <ConfirmAction action={markAllRead} label={t.notifications.markAllRead} message={fmt(t.notifications.unread, { count: unread })} confirmVariant="primary" icon={<CheckCheck className="h-4 w-4" />} /> : null}
      />
      <Card>
        {rows.length === 0 ? <EmptyState icon={<Bell className="h-5 w-5" />} title={t.notifications.empty} /> : (
          <ul className="divide-y divide-line">
            {rows.map((n) => {
              const { heading, detail } = renderNotification(n, t, locale, ctx.org.currency);
              const inner = (
                <div className="flex gap-3 px-5 py-3.5">
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-electric-600")} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-[14px] text-ink", !n.read_at && "font-semibold")}>{heading}</p>
                    <p className="truncate text-[13px] text-ink-soft">{detail}</p>
                    <p className="mt-0.5 text-[12px] text-mute">{formatDate(n.created_at, locale, { dateStyle: "medium", timeStyle: "short" })}</p>
                  </div>
                </div>
              );
              return <li key={n.id}>{n.link?.startsWith("/") ? <Link href={n.link} className="block hover:bg-canvas">{inner}</Link> : inner}</li>;
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
