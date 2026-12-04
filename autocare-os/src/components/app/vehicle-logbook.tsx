import { Download, FileText, Pencil, ReceiptText, Wrench } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/feedback";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { fmt, formatDate, formatMoney, formatNumber } from "@/i18n/format";
import { cn } from "@/lib/cn";
import type { MaintenanceRow } from "./maintenance-list";

export type LogItem =
  | { type: "work"; date: string; row: MaintenanceRow }
  | { type: "expense"; date: string; id: string; category: keyof Dictionary["expenseCategories"]; amount: number; currency: string; description: string | null }
  | { type: "document"; date: string; id: string; title: string; docType: keyof Dictionary["documents"]["types"]; expires_at: string | null; url: string | null };

const STYLE = {
  work: { Icon: Wrench, dot: "bg-brand", tile: "bg-electric-50 text-electric-600" },
  expense: { Icon: ReceiptText, dot: "bg-violet-600", tile: "bg-violet-100 text-violet-600" },
  document: { Icon: FileText, dot: "bg-cyan-600", tile: "bg-cyan-100 text-cyan-600" },
};

/** One chronological logbook per vehicle: work orders, expenses and documents together. */
export function VehicleLogbook({ items, t, locale, currency, editable }: { items: LogItem[]; t: Dictionary; locale: Locale; currency: string; editable: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  let lastMonth = "";
  return (
    <ol className="relative">
      <span className="absolute inset-y-2 start-[19px] w-0.5 rounded-full bg-gradient-to-b from-electric-100 via-line to-transparent" aria-hidden />
      {items.map((it, i) => {
        const month = it.date.slice(0, 7);
        const header = month !== lastMonth ? (lastMonth = month, true) : false;
        const { Icon, tile } = STYLE[it.type];
        return (
          <li key={`${it.type}-${i}`} className="relative">
            {header ? (
              <p className="relative z-[1] mb-2 mt-5 ps-12 text-[12px] font-bold uppercase tracking-wider text-mute">
                {formatDate(`${month}-01`, locale, { month: "long", year: "numeric" })}
              </p>
            ) : null}
            <div className="flex gap-3 pb-3">
              <span className={cn("relative z-[1] mt-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] ring-4 ring-surface", tile)}><Icon className="h-4.5 w-4.5" aria-hidden /></span>
              <div className="lift min-w-0 flex-1 rounded-[14px] border border-line/80 bg-surface px-4 py-3">
                {it.type === "work" ? (
                  <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-[14.5px] font-semibold text-ink">
                        {it.row.title || t.maintenanceKinds[it.row.kind]}
                        {it.row.title ? <Badge tone={it.row.kind === "repair" ? "danger" : "info"}>{t.maintenanceKinds[it.row.kind]}</Badge> : null}
                      </p>
                      <p className="text-[12.5px] text-mute">{[formatDate(it.row.performed_at, locale), it.row.mileage != null ? `${formatNumber(it.row.mileage, locale)} ${t.common.km}` : null, it.row.garage_name].filter(Boolean).join(" · ")}</p>
                      {it.row.description ? <p className="mt-1 line-clamp-2 text-[13px] text-ink-soft">{it.row.description}</p> : null}
                      {it.row.next_due_date || it.row.next_due_mileage != null ? (
                        <p className="mt-1.5">
                          <Badge tone={it.row.next_due_date && it.row.next_due_date < today ? "danger" : "warning"} className="whitespace-normal!">
                            {t.maintenance.nextDue} : {[it.row.next_due_date ? formatDate(it.row.next_due_date, locale) : null, it.row.next_due_mileage != null ? `${formatNumber(it.row.next_due_mileage, locale)} ${t.common.km}` : null].filter(Boolean).join(" / ")}
                          </Badge>
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {it.row.cost != null ? <span className="tnum text-[15px] font-bold text-ink">{formatMoney(Number(it.row.cost), currency, locale)}</span> : null}
                      {it.row.invoice_url ? <a href={it.row.invoice_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-[12.5px] font-semibold text-electric-600 hover:bg-electric-50"><FileText className="h-3.5 w-3.5" />{t.maintenance.invoiceLink}</a> : null}
                      {editable ? <Link href={`/maintenance/${it.row.id}/edit`} className="rounded-[8px] p-1.5 text-mute hover:bg-canvas hover:text-ink" aria-label={t.common.edit}><Pencil className="h-4 w-4" /></Link> : null}
                    </div>
                  </div>
                ) : it.type === "expense" ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-ink">{t.expenseCategories[it.category]}</p>
                      <p className="truncate text-[12.5px] text-mute">{[formatDate(it.date, locale), it.description].filter(Boolean).join(" · ")}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="tnum text-[15px] font-bold text-ink">{formatMoney(Number(it.amount), it.currency, locale)}</span>
                      {editable ? <Link href={`/expenses/${it.id}/edit`} className="rounded-[8px] p-1.5 text-mute hover:bg-canvas hover:text-ink" aria-label={t.common.edit}><Pencil className="h-4 w-4" /></Link> : null}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[14.5px] font-semibold text-ink">{it.title}</p>
                      <p className="text-[12.5px] text-mute">{t.documents.types[it.docType]} · {formatDate(it.date, locale)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {it.expires_at ? <Badge tone={it.expires_at < today ? "danger" : "neutral"}>{it.expires_at < today ? t.documents.expired : fmt(t.documents.expires, { date: formatDate(it.expires_at, locale) })}</Badge> : null}
                      {it.url ? <a href={it.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-[12.5px] font-semibold text-electric-600 hover:bg-electric-50"><Download className="h-3.5 w-3.5" />{t.documents.download}</a> : null}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
