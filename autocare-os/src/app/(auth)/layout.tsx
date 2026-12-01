import Link from "next/link";
import { LocaleSwitcher } from "@/components/app/locale-switcher";
import { Notice } from "@/components/ui/feedback";
import { Logo } from "@/components/ui/logo";
import { getI18n } from "@/i18n/server";
import { isSupabaseConfigured } from "@/lib/env";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = await getI18n();
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="relative hidden overflow-hidden bg-navy-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Link href="/"><Logo inverted /></Link>
        <div className="max-w-[440px]">
          <p className="text-[34px] font-bold leading-[1.1] tracking-tight">{t.brand.tagline}</p>
          <ul className="mt-8 space-y-3 text-[15px] text-navy-300">
            <li>— {t.landing.features.vehicles.title}</li>
            <li>— {t.landing.features.maintenance.title}</li>
            <li>— {t.landing.features.expenses.title}</li>
            <li>— {t.landing.benefits.secure.title}</li>
          </ul>
        </div>
        <p className="text-[13px] text-navy-300">{t.landing.footer.replace("{year}", String(new Date().getFullYear()))}</p>
        <svg aria-hidden viewBox="0 0 400 400" className="pointer-events-none absolute -end-24 -bottom-24 h-[420px] w-[420px] opacity-[0.08]">
          <path d="M60 280a140 140 0 0 1 280 0" fill="none" stroke="#fff" strokeWidth="28" strokeLinecap="round" />
          <path d="M200 280 270 160" stroke="#fff" strokeWidth="28" strokeLinecap="round" />
        </svg>
      </aside>
      <main className="flex flex-col px-4 py-6 sm:px-8">
        <div className="flex items-center justify-between">
          <Link href="/" className="lg:invisible"><Logo /></Link>
          <LocaleSwitcher />
        </div>
        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-10">
          {!isSupabaseConfigured ? (
            <Notice tone="warning" title={t.auth.notConfiguredTitle} className="mb-6">{t.auth.notConfiguredBody}</Notice>
          ) : null}
          {children}
        </div>
        <nav className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[12.5px] text-mute" aria-label="Legal">
          <Link href="/legal/notice" className="hover:text-ink">{t.legal.notice}</Link>
          <Link href="/legal/privacy" className="hover:text-ink">{t.legal.privacy}</Link>
          <Link href="/legal/terms" className="hover:text-ink">{t.legal.terms}</Link>
        </nav>
      </main>
    </div>
  );
}
