"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";

export type NavGroup = "fleet" | "logbook" | "people" | "account";

/** Segmented control linking the pages of one navigation section (the URLs stay unchanged). */
export function SubNav({ group }: { group: NavGroup }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const items: Record<NavGroup, Array<{ href: string; label: string }>> = {
    fleet: [
      { href: "/vehicles", label: t.nav.vehicles },
      { href: "/autoscan", label: t.ui.scan },
    ],
    logbook: [
      { href: "/maintenance", label: t.nav.maintenance },
      { href: "/expenses", label: t.nav.expenses },
      { href: "/documents", label: t.nav.documents },
    ],
    people: [
      { href: "/team", label: t.nav.team },
      { href: "/drivers", label: t.drivers.title },
    ],
    account: [
      { href: "/settings", label: t.nav.settings },
      { href: "/billing", label: t.nav.billing },
      { href: "/notifications", label: t.notifications.title },
    ],
  };
  return (
    <nav aria-label={group} className="-mx-1 overflow-x-auto px-1">
      <div className="inline-flex gap-1 rounded-[14px] border border-line/80 bg-surface/80 p-1 shadow-[var(--shadow-card)] backdrop-blur">
        {items[group].map((it) => {
          const active = pathname === it.href || (pathname.startsWith(it.href + "/") && !pathname.endsWith("/new"));
          return (
            <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined}
              className={cn("press whitespace-nowrap rounded-[10px] px-4 py-2 text-[13.5px] font-semibold transition-all duration-200",
                active ? "bg-brand text-white shadow-[0_6px_16px_-8px_rgb(31_92_255/0.8)]" : "text-mute hover:bg-canvas hover:text-ink")}>
              {it.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
