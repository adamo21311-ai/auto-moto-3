import { ArrowLeft, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Notice } from "@/components/ui/feedback";
import { Logo } from "@/components/ui/logo";
import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { requirePlatformAdmin } from "@/lib/platform-admin";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const NAV = [
  ["overview", "/admin"],
  ["organizations", "/admin/organizations"],
  ["support", "/admin/support"],
  ["errors", "/admin/errors"],
  ["usage", "/admin/usage"],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { admin } = await requirePlatformAdmin();
  const { t } = await getI18n();
  const path = (await headers()).get("x-pathname") ?? "/admin";
  const a = t.xAdmin;
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1200px] items-center gap-4 px-4 py-3 sm:px-6">
          <Link href="/admin" className="flex items-center gap-2"><Logo /></Link>
          <span className="flex items-center gap-1.5 rounded-full bg-navy-900 px-2.5 py-1 text-[12px] font-semibold text-white"><ShieldCheck className="h-3.5 w-3.5" />{a.title}</span>
          <Link href="/dashboard" className="ml-auto inline-flex items-center gap-1 text-[13px] font-medium text-mute hover:text-ink"><ArrowLeft className="h-4 w-4" />AutoCare OS</Link>
        </div>
        <nav className="mx-auto flex max-w-[1200px] gap-1 overflow-x-auto px-4 pb-2 sm:px-6" aria-label={a.title}>
          {NAV.map(([key, href]) => {
            const active = href === "/admin" ? path === "/admin" : path.startsWith(href);
            return (
              <Link key={key} href={href} aria-current={active ? "page" : undefined}
                className={cn("press shrink-0 rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold", active ? "bg-electric-600 text-white" : "text-ink-soft hover:bg-canvas")}>
                {a.nav[key]}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6">
        {admin ? children : <Notice tone="danger">{a.noServiceKey}</Notice>}
      </main>
    </div>
  );
}
