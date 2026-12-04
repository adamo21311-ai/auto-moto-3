"use client";

import { Bell, BookOpen, Car, ChevronsUpDown, CircleHelp, CircleUserRound, Home, LifeBuoy, LogOut, Menu, Moon, Plus, ScanLine, Search, Sun, X } from "lucide-react";
import { setTheme } from "@/app/(app)/theme-actions";
import { openTour, WelcomeTour } from "./welcome-tour";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { switchOrganization } from "@/app/(app)/org-actions";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import type { MemberRole } from "@/lib/types";
import { Logo } from "../ui/logo";
import { CommandPalette, type PaletteVehicle } from "./command-palette";
import { LocaleSwitcher } from "./locale-switcher";

type Section = { key: string; href: string; Icon: typeof Car; match: string[] };

// Five sections instead of twelve entries: related pages share one section and a segmented sub-navigation.
const SECTIONS: Section[] = [
  { key: "dashboard", href: "/dashboard", Icon: Home, match: ["/dashboard"] },
  { key: "vehicles", href: "/vehicles", Icon: Car, match: ["/vehicles", "/autoscan", "/drivers"] },
  { key: "logbook", href: "/maintenance", Icon: BookOpen, match: ["/maintenance", "/expenses", "/documents", "/assistant"] },
];
const ACCOUNT: Section = { key: "account", href: "/settings", Icon: CircleUserRound, match: ["/settings", "/team", "/billing"] };
// Driver accounts get a reduced app: their space, notifications, help and account settings.
const DRIVER_HOME: Section = { key: "dashboard", href: "/driver", Icon: Home, match: ["/driver"] };
const NOTIFS: Section = { key: "notifications", href: "/notifications", Icon: Bell, match: ["/notifications"] };

export interface ShellProps {
  user: { name: string; email: string };
  org: { id: string; name: string };
  role: MemberRole;
  orgs: Array<{ id: string; name: string }>;
  unread: number;
  vehicles: PaletteVehicle[];
  theme: "light" | "dark";
  children: React.ReactNode;
}

const isIn = (pathname: string, prefixes: string[]) => prefixes.some((p) => pathname === p || pathname.startsWith(p + "/"));

function useLabels() {
  const { t } = useI18n();
  return (key: string) =>
    ({ dashboard: t.ui.home, vehicles: t.nav.vehicles, logbook: t.ui.logbook, account: t.ui.account, notifications: t.notifications.title })[key] ?? key;
}

function OrgSwitcher({ org, orgs }: { org: ShellProps["org"]; orgs: ShellProps["orgs"] }) {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  const initial = org.name.slice(0, 1).toUpperCase();
  const inner = (
    <span className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-white/10 text-[13px] font-bold text-white">{initial}</span>
      <span className="flex-1 truncate text-[14px] font-semibold text-white">{org.name}</span>
      {orgs.length > 1 ? <ChevronsUpDown className="h-4 w-4 text-navy-300" aria-hidden /> : null}
    </span>
  );
  if (orgs.length <= 1) return <div className="rounded-[12px] border border-white/10 px-2.5 py-2">{inner}</div>;
  return (
    <label className="relative block rounded-[12px] border border-white/10 px-2.5 py-2 transition-colors hover:border-white/25">
      <span className="sr-only">{t.nav.switchOrg}</span>
      {inner}
      <select className="absolute inset-0 cursor-pointer opacity-0" value={org.id} disabled={pending}
        onChange={(e) => { const id = e.target.value; start(() => switchOrganization(id)); }}>
        {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  );
}

function SideLink({ href, label, Icon, active, badge, onClick }: { href: string; label: string; Icon: typeof Car; active: boolean; badge?: number; onClick?: () => void }) {
  return (
    <Link href={href} onClick={onClick} aria-current={active ? "page" : undefined}
      className={cn("group relative flex h-11 items-center gap-3 rounded-[12px] px-3 text-[14.5px] font-medium transition-all duration-200",
        active ? "bg-white/[0.09] text-white" : "text-navy-300 hover:translate-x-0.5 hover:bg-white/5 hover:text-white")}>
      <span className={cn("absolute inset-y-2 start-0 w-1 rounded-full transition-all duration-300", active ? "bg-brand opacity-100" : "opacity-0")} aria-hidden />
      <Icon className={cn("h-[19px] w-[19px] shrink-0 transition-colors", active ? "text-[#7b8cff]" : "")} aria-hidden />
      <span className="flex-1 truncate">{label}</span>
      {badge ? <span className="min-w-6 rounded-full bg-brand px-2 py-0.5 text-center text-[11px] font-bold text-white">{badge > 99 ? "99+" : badge}</span> : null}
    </Link>
  );
}

function SidebarContent({ user, org, orgs, unread, theme, role, onNavigate, onSearch }: Omit<ShellProps, "children" | "vehicles"> & { onNavigate?: () => void; onSearch: () => void }) {
  const { t } = useI18n();
  const label = useLabels();
  const pathname = usePathname();
  const driver = role === "driver";
  return (
    <div className="flex h-full flex-col gap-4 px-3 py-5">
      <div className="px-2"><Link href={driver ? "/driver" : "/dashboard"} onClick={onNavigate}><Logo inverted /></Link></div>
      <OrgSwitcher org={org} orgs={orgs} />

      {driver ? null : <>
      <Link href="/autoscan" onClick={onNavigate}
        className="press pulse-ring flex h-12 items-center justify-center gap-2 rounded-[14px] bg-brand text-[15px] font-semibold text-white shadow-[0_10px_28px_-10px_rgb(91_76_240/0.9)] transition hover:brightness-110">
        <ScanLine className="h-5 w-5" aria-hidden />{t.ui.scan}
      </Link>
      <button type="button" onClick={onSearch}
        className="flex h-10 items-center gap-2.5 rounded-[12px] border border-white/10 px-3 text-[13.5px] text-navy-300 transition-colors hover:border-white/25 hover:text-white">
        <Search className="h-4 w-4" aria-hidden /><span className="flex-1 text-start">{t.ui.search}</span>
        <kbd className="rounded-[6px] bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold">Ctrl K</kbd>
      </button>
      </>}

      <nav className="mt-1 flex flex-col gap-1" aria-label="Main">
        {(driver ? [DRIVER_HOME] : SECTIONS).map((s) => <SideLink key={s.key} href={s.href} Icon={s.Icon} label={label(s.key)} active={isIn(pathname, s.match)} onClick={onNavigate} />)}
      </nav>

      <div className="mt-auto flex flex-col gap-1">
        <SideLink href="/notifications" Icon={Bell} label={t.notifications.title} active={isIn(pathname, ["/notifications"])} badge={unread} onClick={onNavigate} />
        <SideLink href="/support" Icon={LifeBuoy} label={t.xSupport.nav} active={isIn(pathname, ["/support"])} onClick={onNavigate} />
        <SideLink href={ACCOUNT.href} Icon={ACCOUNT.Icon} label={t.ui.account} active={isIn(pathname, ACCOUNT.match)} onClick={onNavigate} />
        <div className="mt-3 flex items-center gap-3 rounded-[14px] bg-white/5 px-3 py-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-[13px] font-bold text-white">
            {(user.name || user.email).slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-white">{user.name || user.email}</p>
            <p className="truncate text-[12px] text-navy-300">{user.email}</p>
          </div>
          <form action="/auth/signout" method="post">
            <button type="submit" className="rounded-[8px] p-1.5 text-navy-300 hover:bg-white/10 hover:text-white" title={t.nav.signOut} aria-label={t.nav.signOut}>
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </div>
        <div className="flex flex-col gap-2 px-2 pt-2">
          <Link href="/onboarding?new=1" onClick={onNavigate} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-navy-300 hover:text-white">
            <Plus className="h-3.5 w-3.5" />{t.nav.newOrg}
          </Link>
          <div className="flex items-center justify-between">
            <LocaleSwitcher tone="dark" />
            <ThemeToggle theme={theme} />
          </div>
          {driver ? null : <button type="button" onClick={() => { onNavigate?.(); openTour(); }} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-navy-300 hover:text-white">
            <CircleHelp className="h-3.5 w-3.5" />{t.simple.tour.replay}
          </button>}
        </div>
      </div>
    </div>
  );
}

function ThemeToggle({ theme }: { theme: "light" | "dark" }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  const dark = theme === "dark";
  return (
    <button type="button" disabled={pending} title={dark ? t.simple.theme.light : t.simple.theme.dark} aria-label={dark ? t.simple.theme.light : t.simple.theme.dark}
      onClick={() => start(async () => { await setTheme(dark ? "light" : "dark"); router.refresh(); })}
      className="press relative flex h-8 w-14 items-center rounded-full bg-white/10 p-1 transition-colors hover:bg-white/15">
      <span className={cn("flex h-6 w-6 items-center justify-center rounded-full bg-white text-navy-900 shadow transition-transform duration-300", dark && "translate-x-6 rtl:-translate-x-6")}>
        {dark ? <Moon className="h-3.5 w-3.5 text-[#5b4cf0]" /> : <Sun className="h-3.5 w-3.5 text-[#f59e0b]" />}
      </span>
    </button>
  );
}

export function AppShell({ user, org, orgs, unread, vehicles, theme, role, children }: ShellProps) {
  const { t } = useI18n();
  const label = useLabels();
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((v) => !v); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const openSearch = () => { setOpen(false); setPalette(true); };
  const driver = role === "driver";

  return (
    <div data-theme={theme} className="min-h-dvh bg-canvas lg:ps-[272px]">
      {driver ? null : <WelcomeTour />}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-[272px] overflow-y-auto bg-[linear-gradient(180deg,#0a1a3f_0%,#0b1640_60%,#120f45_100%)] lg:block">
        <SidebarContent user={user} org={org} orgs={orgs} unread={unread} theme={theme} role={role} onSearch={openSearch} />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line/70 bg-surface/85 px-3 backdrop-blur-md lg:hidden">
        <Link href={driver ? "/driver" : "/dashboard"} className="ps-1"><Logo /></Link>
        <div className="flex items-center">
          {driver ? null : <button type="button" onClick={openSearch} className="flex h-11 w-11 items-center justify-center rounded-[10px] text-ink hover:bg-canvas" aria-label={t.ui.search}>
            <Search className="h-5 w-5" />
          </button>}
          <Link href="/notifications" className="relative flex h-11 w-11 items-center justify-center rounded-[10px] text-ink hover:bg-canvas" aria-label={t.notifications.title}>
            <Bell className="h-5 w-5" />
            {unread ? <span className="absolute end-1.5 top-1.5 min-w-4 rounded-full bg-brand px-1 text-center text-[10px] font-bold leading-4 text-white">{unread > 9 ? "9+" : unread}</span> : null}
          </Link>
          <button type="button" onClick={() => setOpen(true)} className="flex h-11 w-11 items-center justify-center rounded-[10px] text-ink hover:bg-canvas" aria-label={t.nav.menu} aria-expanded={open}>
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <button type="button" className="absolute inset-0 bg-navy-950/50 animate-[fade-in_0.2s_ease-out]" aria-label={t.common.close} onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 start-0 w-[min(300px,86vw)] overflow-y-auto bg-[#0a1a3f] shadow-[var(--shadow-pop)] animate-[slide-in-left_0.25s_cubic-bezier(0.2,0.7,0.2,1)]">
            <button type="button" onClick={() => setOpen(false)} className="absolute end-2 top-4 flex h-10 w-10 items-center justify-center rounded-[10px] text-navy-300 hover:text-white" aria-label={t.common.close}>
              <X className="h-5 w-5" />
            </button>
            <SidebarContent user={user} org={org} orgs={orgs} unread={unread} theme={theme} role={role} onNavigate={() => setOpen(false)} onSearch={openSearch} />
          </div>
        </div>
      ) : null}

      {driver ? null : <CommandPalette vehicles={vehicles} open={palette} onClose={() => setPalette(false)} />}

      <main className="mx-auto w-full max-w-[1280px] px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">{children}</main>

      {/* Mobile bottom navigation with a central scan button */}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line/70 bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden" aria-label="Quick">
        <div className={cn("grid items-end", driver ? "grid-cols-3" : "grid-cols-5")}>
          {(driver ? [DRIVER_HOME, NOTIFS, ACCOUNT] : [SECTIONS[0], SECTIONS[1], null, SECTIONS[2], ACCOUNT]).map((s, i) => {
            if (!s) {
              return (
                <div key="scan" className="flex justify-center">
                  <Link href="/autoscan" aria-label={t.ui.scan}
                    className="press -mt-6 mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-brand text-white shadow-[0_10px_24px_-8px_rgb(91_76_240/0.9)] ring-4 ring-surface">
                    <ScanLine className="h-6 w-6" />
                  </Link>
                </div>
              );
            }
            const active = isIn(pathname, s.match);
            return (
              <Link key={i} href={s.href} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors", active ? "text-electric-600" : "text-mute")}>
                <s.Icon className={cn("h-5 w-5 transition-transform", active && "scale-110")} aria-hidden />
                <span className="max-w-full truncate px-1">{label(s.key)}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
