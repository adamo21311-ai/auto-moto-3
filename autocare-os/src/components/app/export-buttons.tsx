import { Download, FileSpreadsheet, FileText } from "lucide-react";
import type { Dictionary } from "@/i18n/dictionaries";

/** CSV / Excel / PDF download links for one export (plain links: the browser downloads the file). */
export function ExportButtons({ href, t, label, formats = ["csv", "xlsx", "pdf"] }: { href: string; t: Dictionary; label?: string; formats?: Array<"csv" | "xlsx" | "pdf"> }) {
  const sep = href.includes("?") ? "&" : "?";
  const icon = { csv: Download, xlsx: FileSpreadsheet, pdf: FileText };
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5" role="group" aria-label={label ?? t.xExports.title}>
      {label ? <span className="me-1 text-[13px] font-semibold text-ink-soft">{label}</span> : null}
      {formats.map((f) => {
        const Icon = icon[f];
        return (
          <a key={f} href={`${href}${sep}format=${f}`} download
            className="press inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-line-strong bg-surface px-3 text-[13px] font-semibold text-ink transition-colors hover:border-electric-600 hover:text-electric-600">
            <Icon className="h-3.5 w-3.5" aria-hidden />{t.xExports[f]}
          </a>
        );
      })}
    </div>
  );
}
