import { Download, FileText, Image as ImageIcon, Trash2 } from "lucide-react";
import Link from "next/link";
import { deleteDocument } from "@/app/(app)/documents/actions";
import { ConfirmAction } from "@/components/ui/client";
import { Badge } from "@/components/ui/feedback";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { fmt, formatDate } from "@/i18n/format";

export interface DocumentRow {
  id: string;
  title: string;
  type: keyof Dictionary["documents"]["types"];
  mime_type: string | null;
  issued_at: string | null;
  expires_at: string | null;
  vehicle_id: string | null;
  plate?: string | null;
  url?: string | null;
}

export function DocumentList({ rows, t, locale, editable, showVehicle }: { rows: DocumentRow[]; t: Dictionary; locale: Locale; editable: boolean; showVehicle?: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  return (
    <ul className="divide-y divide-line">
      {rows.map((d) => {
        const expired = d.expires_at != null && d.expires_at < today;
        const expiring = !expired && d.expires_at != null && d.expires_at <= soon;
        const Icon = d.mime_type?.startsWith("image/") ? ImageIcon : FileText;
        return (
          <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-navy-100 text-navy-700"><Icon className="h-5 w-5" aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold text-ink">{d.title}</p>
              <p className="flex flex-wrap items-center gap-x-2 text-[12.5px] text-mute">
                <span>{t.documents.types[d.type]}</span>
                {showVehicle ? (d.plate ? <Link href={`/vehicles/${d.vehicle_id}?tab=documents`} className="font-semibold text-ink-soft hover:underline">· {d.plate}</Link> : <span>· {t.documents.general}</span>) : null}
                {d.issued_at ? <span>· {formatDate(d.issued_at, locale)}</span> : null}
              </p>
            </div>
            {d.expires_at ? (
              <Badge tone={expired ? "danger" : expiring ? "warning" : "neutral"}>{expired ? `${t.documents.expired} · ${formatDate(d.expires_at, locale)}` : fmt(t.documents.expires, { date: formatDate(d.expires_at, locale) })}</Badge>
            ) : null}
            {d.url ? (
              <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-[8px] px-2 py-1.5 text-[13px] font-semibold text-electric-600 hover:bg-electric-50">
                <Download className="h-4 w-4" />{t.documents.download}
              </a>
            ) : null}
            {editable ? <ConfirmAction action={deleteDocument.bind(null, d.id)} label={t.common.delete} message={t.documents.confirmDelete} variant="ghost" size="sm" icon={<Trash2 className="h-4 w-4" />} /> : null}
          </li>
        );
      })}
    </ul>
  );
}
