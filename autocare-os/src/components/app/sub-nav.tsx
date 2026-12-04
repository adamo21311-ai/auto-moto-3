"use client";

import { Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";

export type NavGroup = "fleet" | "logbook" | "people" | "account";

/** Segmented control linking the pages of one navigation section (the URLs stay unchanged). */
export function SubNav({ group }: { group: NavGroup }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const items: Record<NavGroup, Array<{ href: string; label: string; ai?: boolean }>> = {
    fleet: [
      { href: "/vehicles", label: t.nav.vehicles },
      { href: "/drivers", label: t.drivers.title },
    ],
    logbook: [
      { href: "/maintenance", label: t.nav.maintenance },
      { href: "/expenses", label: t.nav.expenses },
      { href: "/documents", label: t.nav.documents },
      { href: "/assistant", label: t.nav.assistant, ai: true },
    ],
    people: [
      { href: "/team", label: t.nav.team },
    ],
    account: [
      { href: "/settings", label: t.nav.settings },
      { href: "/team", label: t.nav.team },
      { href: "/team/history", label: t.xHistory.tab },
      { href: "/billing", label: t.nav.billing },
    ],
  };
  return (
    <nav aria-label={group} className="-mx-1 min-w-0 max-w-full overflow-x-auto px-1 pb-1">
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-[14px] border border-line/80 bg-surface/80 p-1 shadow-[var(--shadow-card)] backdrop-blur">
        {items[group].map((it, _, all) => {
          const matches = (href: string) => pathname === href || (pathname.startsWith(href + "/") && !pathname.endsWith("/new"));
          // The most specific entry wins (/team/history must not also highlight /team).
          const active = matches(it.href) && !all.some((o) => o.href.length > it.href.length && matches(o.href));
          return (
            <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined}
              className={cn("press whitespace-nowrap rounded-[10px] px-2.5 py-2 text-[13px] font-semibold sm:px-4 sm:text-[13.5px] transition-all duration-200",
                active ? "bg-brand text-white shadow-[0_6px_16px_-8px_rgb(31_92_255/0.8)]" : "text-mute hover:bg-canvas hover:text-ink")}>
              {it.ai ? <Sparkles className={cn("me-1.5 inline h-3.5 w-3.5", !active && "text-violet-600")} aria-hidden /> : null}{it.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
