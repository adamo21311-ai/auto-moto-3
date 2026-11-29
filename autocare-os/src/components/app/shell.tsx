"use client";

import {
  Bot, Car, ChevronsUpDown, CreditCard, FileText, LayoutDashboard, LogOut, Menu, Plus, ReceiptText, ScanLine, Settings, Users, Wrench, X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { switchOrganization } from "@/app/(app)/org-actions";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import type { MemberRole } from "@/lib/types";
import { Logo } from "../ui/logo";
import { LocaleSwitcher } from "./locale-switcher";

type NavKey = "dashboard" | "vehicles" | "autoscan" | "maintenance" | "expenses" | "documents" | "assistant" | "team" | "settings" | "billing";

const MAIN: Array<{ key: NavKey; href: string; Icon: typeof Car; phase?: number }> = [
  { key: "dashboard", href: "/dashboard", Icon: LayoutDashboard },
  { key: "vehicles", href: "/vehicles", Icon: Car },
  { key: "autoscan", href: "/autoscan", Icon: ScanLine, phase: 2 },
  { key: "maintenance", href: "/maintenance", Icon: Wrench, phase: 2 },
  { key: "expenses", href: "/expenses", Icon: ReceiptText, phase: 3 },
  { key: "documents", href: "/documents", Icon: FileText, phase: 3 },
  { key: "assistant", href: "/assistant", Icon: Bot, phase: 4 },
];
const ADMIN: Array<{ key: NavKey; href: string; Icon: typeof Car }> = [
  { key: "team", href: "/team", Icon: Users },
  { key: "settings", href: "/settings", Icon: Settings },
  { key: "billing", href: "/billing", Icon: CreditCard },
];

export interface ShellProps {
  user: { name: string; email: string };
  org: { id: string; name: string };
  role: MemberRole;
  orgs: Array<{ id: string; name: string }>;
  children: React.ReactNode;
}

function NavLink({ href, label, Icon, active, soon, onClick }: { href: string; label: string; Icon: typeof Car; active: boolean; soon?: string; onClick?: () => void }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex h-10 items-center gap-3 rounded-[10px] px-3 text-[14px] font-medium transition-colors",
        active ? "bg-white/10 text-white" : "text-navy-300 hover:bg-white/5 hover:text-white",
      )}
    >
      <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-electric-500" : "")} aria-hidden />
      <span className="flex-1 truncate">{label}</span>
      {soon ? <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-navy-300">{soon}</span> : null}
    </Link>
  );
}

function OrgSwitcher({ org, orgs }: { org: ShellProps["org"]; orgs: ShellProps["orgs"] }) {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  if (orgs.length <= 1) {
    return (
      <div className="rounded-[12px] border border-white/10 px-3 py-2.5">
        <p className="truncate text-[14px] font-semibold text-white">{org.name}</p>
      </div>
    );
  }
  return (
    <label className="relative block rounded-[12px] border border-white/10 px-3 py-2.5 hover:border-white/20">
      <span className="sr-only">{t.nav.switchOrg}</span>
      <span className="flex items-center gap-2">
        <span className="flex-1 truncate text-[14px] font-semibold text-white">{org.name}</span>
        <ChevronsUpDown className="h-4 w-4 text-navy-300" aria-hidden />
      </span>
      <select
        className="absolute inset-0 cursor-pointer opacity-0"
        value={org.id}
        disabled={pending}
        onChange={(e) => {
          const id = e.target.value;
          start(() => switchOrganization(id));
        }}
      >
        {orgs.map((o) => (
          <option key={o.id} value={o.id}>{o.name}</option>
        ))}
      </select>
    </label>
  );
}

function SidebarContent({ user, org, orgs, onNavigate }: Omit<ShellProps, "children" | "role"> & { onNavigate?: () => void }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  return (
    <div className="flex h-full flex-col gap-5 px-3 py-5">
      <div className="px-2"><Link href="/dashboard" onClick={onNavigate}><Logo inverted /></Link></div>
      <OrgSwitcher org={org} orgs={orgs} />
      <nav className="flex flex-col gap-0.5" aria-label="Main">
        {MAIN.map(({ key, href, Icon, phase }) => (
          <NavLink key={key} href={href} Icon={Icon} label={t.nav[key]} active={isActive(href)} soon={phase ? t.common.comingSoon : undefined} onClick={onNavigate} />
        ))}
      </nav>
      <div className="h-px bg-white/10" />
      <nav className="flex flex-col gap-0.5" aria-label="Organization">
        {ADMIN.map(({ key, href, Icon }) => (
          <NavLink key={key} href={href} Icon={Icon} label={t.nav[key]} active={isActive(href)} onClick={onNavigate} />
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-3">
        <div className="flex items-center gap-3 rounded-[12px] bg-white/5 px-3 py-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-electric-600 text-[13px] font-bold text-white">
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
        <div className="flex flex-col gap-2 px-2">
          <Link href="/onboarding?new=1" onClick={onNavigate} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-navy-300 hover:text-white">
            <Plus className="h-3.5 w-3.5" />{t.nav.newOrg}
          </Link>
          <LocaleSwitcher tone="dark" />
        </div>
      </div>
    </div>
  );
}

export function AppShell({ user, org, orgs, children }: ShellProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  return (
    <div className="min-h-dvh lg:ps-[264px]">
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-[264px] bg-navy-900 lg:block">
        <SidebarContent user={user} org={org} orgs={orgs} />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-surface/95 px-4 backdrop-blur lg:hidden">
        <Link href="/dashboard"><Logo /></Link>
        <button type="button" onClick={() => setOpen(true)} className="-me-2 flex h-11 w-11 items-center justify-center rounded-[10px] text-ink hover:bg-canvas" aria-label={t.nav.menu} aria-expanded={open}>
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <button type="button" className="absolute inset-0 bg-navy-950/50" aria-label={t.common.close} onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 start-0 w-[min(300px,86vw)] overflow-y-auto bg-navy-900 shadow-[var(--shadow-pop)]">
            <button type="button" onClick={() => setOpen(false)} className="absolute end-2 top-4 flex h-10 w-10 items-center justify-center rounded-[10px] text-navy-300 hover:text-white" aria-label={t.common.close}>
              <X className="h-5 w-5" />
            </button>
            <SidebarContent user={user} org={org} orgs={orgs} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      ) : null}

      <main className="mx-auto w-full max-w-[1280px] px-4 pb-24 pt-6 sm:px-6 lg:px-10 lg:pt-10">{children}</main>

      {/* Mobile bottom navigation for the most used sections */}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Quick">
        {[MAIN[0], MAIN[1], ADMIN[0], ADMIN[1]].map(({ key, href, Icon }) => {
          const active = pathname === href || pathname.startsWith(href + "/");
          return (
            <Link key={key} href={href} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-electric-600" : "text-mute")}>
              <Icon className="h-5 w-5" aria-hidden />
              <span className="max-w-full truncate px-1">{t.nav[key]}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
