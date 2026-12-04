import { FileText, Pencil } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/feedback";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { formatDate, formatMoney, formatNumber } from "@/i18n/format";

export interface MaintenanceRow {
  id: string;
  vehicle_id: string;
  kind: keyof Dictionary["maintenanceKinds"];
  title: string | null;
  description: string | null;
  performed_at: string;
  mileage: number | null;
  cost: number | null;
  garage_name: string | null;
  next_due_date: string | null;
  next_due_mileage: number | null;
  invoice_url?: string | null;
  plate?: string;
}

/** Shared list of work orders (maintenance page and vehicle tabs). */
export function MaintenanceList({ rows, t, locale, currency, showVehicle, editable }: { rows: MaintenanceRow[]; t: Dictionary; locale: Locale; currency: string; showVehicle?: boolean; editable?: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => {
        const overdue = r.next_due_date != null && r.next_due_date < today;
        return (
          <li key={r.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:gap-4">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-[14.5px] font-semibold text-ink">
                {showVehicle && r.plate ? <Link href={`/vehicles/${r.vehicle_id}`} className="plate text-[12px] hover:border-electric-600">{r.plate}</Link> : null}
                <span>{r.title || t.maintenanceKinds[r.kind]}</span>
                {r.title ? <Badge tone="neutral">{t.maintenanceKinds[r.kind]}</Badge> : null}
              </p>
              <p className="mt-0.5 text-[13px] text-mute">
                {[formatDate(r.performed_at, locale), r.mileage != null ? `${formatNumber(r.mileage, locale)} ${t.common.km}` : null, r.garage_name].filter(Boolean).join(" · ")}
              </p>
              {r.description ? <p className="mt-1 line-clamp-2 text-[13px] text-ink-soft">{r.description}</p> : null}
              {r.next_due_date || r.next_due_mileage != null ? (
                <p className="mt-1.5">
                  <Badge tone={overdue ? "danger" : "info"} className="whitespace-normal!">
                    {t.maintenance.nextDue} : {[r.next_due_date ? formatDate(r.next_due_date, locale) : null, r.next_due_mileage != null ? `${formatNumber(r.next_due_mileage, locale)} ${t.common.km}` : null].filter(Boolean).join(" / ")}
                    {overdue ? ` · ${t.dashboard.overdue}` : ""}
                  </Badge>
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-3 sm:justify-end">
              {r.cost != null ? <span className="tnum text-[15px] font-semibold text-ink">{formatMoney(Number(r.cost), currency, locale)}</span> : null}
              {r.invoice_url ? (
                <a href={r.invoice_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-[8px] px-2 py-1.5 text-[13px] font-semibold text-electric-600 hover:bg-electric-50">
                  <FileText className="h-4 w-4" />{t.maintenance.invoiceLink}
                </a>
              ) : null}
              {editable ? (
                <Link href={`/maintenance/${r.id}/edit`} className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-mute hover:bg-canvas hover:text-ink" aria-label={t.common.edit}>
                  <Pencil className="h-4 w-4" />
                </Link>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
