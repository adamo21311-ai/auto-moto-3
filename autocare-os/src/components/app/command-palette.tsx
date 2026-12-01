"use client";

import { Car, CornerDownLeft, FileText, LayoutDashboard, Plus, ReceiptText, ScanLine, Search, Settings, Sparkles, Users, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";

export interface PaletteVehicle { id: string; plate: string; label: string }
type Item = { id: string; label: string; hint?: string; href: string; Icon: typeof Car; group: "actions" | "pages" | "vehicles" };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Quick search (Ctrl/⌘ + K): pages, actions and vehicles, fully keyboard-driven. */
export function CommandPalette({ vehicles, open, onClose }: { vehicles: PaletteVehicle[]; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const items: Item[] = useMemo(() => [
    { id: "a-scan", label: t.ui.scan, href: "/autoscan", Icon: ScanLine, group: "actions" },
    { id: "a-vehicle", label: t.vehicles.add, href: "/vehicles/new", Icon: Plus, group: "actions" },
    { id: "a-work", label: t.maintenance.add, href: "/maintenance/new", Icon: Wrench, group: "actions" },
    { id: "a-expense", label: t.expenses.add, href: "/expenses/new", Icon: ReceiptText, group: "actions" },
    { id: "p-dash", label: t.nav.dashboard, href: "/dashboard", Icon: LayoutDashboard, group: "pages" },
    { id: "p-veh", label: t.nav.vehicles, href: "/vehicles", Icon: Car, group: "pages" },
    { id: "p-main", label: t.nav.maintenance, href: "/maintenance", Icon: Wrench, group: "pages" },
    { id: "p-exp", label: t.nav.expenses, href: "/expenses", Icon: ReceiptText, group: "pages" },
    { id: "p-doc", label: t.nav.documents, href: "/documents", Icon: FileText, group: "pages" },
    { id: "p-ai", label: t.nav.assistant, href: "/assistant", Icon: Sparkles, group: "pages" },
    { id: "p-team", label: t.nav.team, href: "/team", Icon: Users, group: "pages" },
    { id: "p-drivers", label: t.drivers.title, href: "/drivers", Icon: Users, group: "pages" },
    { id: "p-settings", label: t.nav.settings, href: "/settings", Icon: Settings, group: "pages" },
    { id: "p-billing", label: t.nav.billing, href: "/billing", Icon: Settings, group: "pages" },
    ...vehicles.map((v) => ({ id: `v-${v.id}`, label: v.plate, hint: v.label, href: `/vehicles/${v.id}`, Icon: Car, group: "vehicles" as const })),
  ], [t, vehicles]);

  const results = useMemo(() => {
    const k = norm(q);
    const list = k ? items.filter((i) => norm(`${i.label} ${i.hint ?? ""}`).includes(k)) : items.filter((i) => i.group !== "vehicles" || vehicles.length <= 6);
    return list.slice(0, 12);
  }, [q, items, vehicles.length]);

  useEffect(() => {
    if (open) {
      setQ("");
      setIndex(0);
      setTimeout(() => input.current?.focus(), 10);
    }
  }, [open]);
  useEffect(() => setIndex(0), [q]);

  if (!open) return null;
  const go = (it: Item | undefined) => {
    if (!it) return;
    onClose();
    router.push(it.href);
  };
  const groupLabel = { actions: t.ui.searchActions, pages: t.ui.searchPages, vehicles: t.ui.searchVehicles };

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label={t.ui.search}>
      <button type="button" className="absolute inset-0 bg-navy-950/45 backdrop-blur-[2px] animate-[fade-in_0.15s_ease-out]" aria-label={t.ui.close} onClick={onClose} />
      <div className="animate-pop relative w-full max-w-[580px] overflow-hidden rounded-[18px] border border-line bg-surface shadow-[var(--shadow-pop)]">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-5 w-5 text-mute" aria-hidden />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t.ui.searchPlaceholder}
            className="h-14 flex-1 bg-transparent text-[16px] outline-none focus-visible:outline-none placeholder:text-mute/70"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
              if (e.key === "Enter") { e.preventDefault(); go(results[index]); }
              if (e.key === "Escape") onClose();
            }}
          />
          <kbd className="hidden rounded-[6px] border border-line px-1.5 py-0.5 text-[11px] font-semibold text-mute sm:inline">Esc</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2" role="listbox">
          {results.length === 0 ? <li className="px-3 py-6 text-center text-[14px] text-mute">{t.ui.searchEmpty}</li> : null}
          {results.map((it, i) => (
            <li key={it.id} role="option" aria-selected={i === index}>
              {i === 0 || results[i - 1].group !== it.group ? <p className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-mute">{groupLabel[it.group]}</p> : null}
              <button type="button" onMouseEnter={() => setIndex(i)} onClick={() => go(it)}
                className={cn("flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-start text-[14.5px] transition-colors", i === index ? "bg-electric-50 text-electric-700" : "text-ink")}>
                <span className={cn("flex h-8 w-8 items-center justify-center rounded-[8px]", i === index ? "bg-brand text-white" : "bg-canvas text-mute")}><it.Icon className="h-4 w-4" aria-hidden /></span>
                <span className={cn("flex-1 truncate font-medium", it.group === "vehicles" && "font-[family-name:var(--font-plate)] tracking-wider")}>{it.label}</span>
                {it.hint ? <span className="truncate text-[13px] text-mute">{it.hint}</span> : null}
                {i === index ? <CornerDownLeft className="h-4 w-4 shrink-0" aria-hidden /> : null}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
