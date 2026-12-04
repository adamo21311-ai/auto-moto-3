import { Card } from "@/components/ui/card";
import { Badge, EmptyState, Notice } from "@/components/ui/feedback";
import { Select, Textarea } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";
import { getI18n } from "@/i18n/server";
import { formatDate } from "@/i18n/format";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { answerTicket } from "../actions";

export const dynamic = "force-dynamic";
const FILTERS = ["open", "in_progress", "closed", "all"] as const;

export default async function AdminSupport({ searchParams }: { searchParams: Promise<{ status?: string; saved?: string; error?: string }> }) {
  const { admin } = await requirePlatformAdmin();
  const { t, locale } = await getI18n();
  if (!admin) return null;
  const sp = await searchParams;
  const a = t.xAdmin;
  const s = t.xSupport;
  const filter = (FILTERS as readonly string[]).includes(sp.status ?? "") ? sp.status! : "open";
  let q = admin.from("support_tickets").select("id, email, name, category, subject, message, status, admin_reply, replied_at, created_at, organization_id").order("created_at", { ascending: false }).limit(100);
  if (filter !== "all") q = q.eq("status", filter);
  const { data: tickets } = await q;
  const orgIds = [...new Set((tickets ?? []).map((tk) => tk.organization_id).filter((x): x is string => !!x))];
  const { data: orgs } = orgIds.length ? await admin.from("organizations").select("id, name").in("id", orgIds) : { data: [] };
  const orgName = new Map((orgs ?? []).map((o) => [o.id, o.name]));
  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-tight text-ink">{a.nav.support}</h1>
      {sp.saved ? <Notice tone="success" className="mt-4">{sp.saved === "emailed" ? a.ticket.emailed : a.ticket.saved}</Notice> : null}
      {sp.error ? <Notice tone="danger" className="mt-4">{t.errors.generic}</Notice> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link key={f} href={`/admin/support?status=${f}`} className={cn("press rounded-full border px-3 py-1.5 text-[13px] font-semibold", filter === f ? "border-navy-900 bg-navy-900 text-white" : "border-line-strong text-ink-soft")}>
            {f === "all" ? a.allFilter : s.statuses[f]}
          </Link>
        ))}
      </div>
      <div className="mt-5 flex flex-col gap-3">
        {!(tickets ?? []).length ? <EmptyState title={s.noTickets} /> : null}
        {(tickets ?? []).map((tk) => (
          <Card key={tk.id} className="p-5" data-ticket={tk.subject}>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[15.5px] font-semibold text-ink">{tk.subject}</p>
              <Badge tone={tk.status === "closed" ? "success" : tk.status === "open" ? "warning" : "info"}>{s.statuses[tk.status as keyof typeof s.statuses]}</Badge>
              <Badge>{s.categories[tk.category as keyof typeof s.categories]}</Badge>
            </div>
            <p className="mt-1 text-[13px] text-mute">
              {a.ticket.from} {tk.name ? `${tk.name} · ` : ""}{tk.email} · {formatDate(tk.created_at, locale)}
              {tk.organization_id ? ` · ${a.ticket.org} ${orgName.get(tk.organization_id) ?? "—"}` : ""}
            </p>
            <p className="mt-3 whitespace-pre-line rounded-[12px] bg-canvas p-3 text-[14px] text-ink">{tk.message}</p>
            <form action={answerTicket.bind(null, tk.id)} className="mt-3 flex flex-col gap-2">
              <label className="text-[13px] font-semibold text-ink" htmlFor={`reply-${tk.id}`}>{a.ticket.reply}</label>
              <Textarea id={`reply-${tk.id}`} name="reply" rows={3} maxLength={5000} defaultValue={tk.admin_reply ?? ""} />
              <div className="flex flex-wrap items-center gap-2">
                <Select name="status" defaultValue={tk.status === "open" ? "closed" : tk.status} aria-label={a.ticket.status} className="w-auto">
                  {(["open", "in_progress", "closed"] as const).map((st) => <option key={st} value={st}>{s.statuses[st]}</option>)}
                </Select>
                <button className={buttonClass("primary", "sm")}>{a.ticket.send}</button>
                {tk.replied_at ? <span className="text-[12.5px] text-mute">{s.reply} · {formatDate(tk.replied_at, locale)}</span> : null}
              </div>
            </form>
          </Card>
        ))}
      </div>
    </div>
  );
}
