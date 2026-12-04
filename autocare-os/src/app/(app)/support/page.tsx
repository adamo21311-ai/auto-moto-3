import { LifeBuoy } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/feedback";
import { SupportForm } from "@/components/support/support-form";
import { getI18n } from "@/i18n/server";
import { formatDate } from "@/i18n/format";
import { getAppContext } from "@/lib/context";

export async function generateMetadata() {
  return { title: (await getI18n()).t.xSupport.title };
}

export default async function SupportPage() {
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  const s = t.xSupport;
  const { data: tickets } = await ctx.supabase.from("support_tickets").select("id, subject, category, message, status, admin_reply, replied_at, created_at").order("created_at", { ascending: false }).limit(20);
  return (
    <div className="mx-auto max-w-[860px]">
      <PageHeader title={s.title} description={s.help} />
      <div className="flex flex-col gap-5">
        <Card className="p-5"><SupportForm signedIn /></Card>
        <Card className="p-5">
          <h2 className="mb-3 text-[17px] font-bold text-ink">{s.myTickets}</h2>
          {(tickets ?? []).length === 0 ? (
            <p className="flex items-center gap-2 text-[14px] text-mute"><LifeBuoy className="h-4 w-4" />{s.noTickets}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {(tickets ?? []).map((tk) => (
                <li key={tk.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="flex-1 text-[14.5px] font-semibold text-ink">{tk.subject}</p>
                    <Badge tone={tk.status === "closed" ? "success" : tk.status === "in_progress" ? "info" : "neutral"}>{s.statuses[tk.status as keyof typeof s.statuses]}</Badge>
                  </div>
                  <p className="text-[12.5px] text-mute">{formatDate(tk.created_at, locale)} · {s.categories[tk.category as keyof typeof s.categories]}</p>
                  {tk.admin_reply ? (
                    <div className="mt-2 rounded-[12px] bg-canvas p-3">
                      <p className="text-[12.5px] font-semibold text-electric-600">{s.reply}{tk.replied_at ? ` · ${formatDate(tk.replied_at, locale)}` : ""}</p>
                      <p className="whitespace-pre-wrap text-[14px] text-ink">{tk.admin_reply}</p>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
