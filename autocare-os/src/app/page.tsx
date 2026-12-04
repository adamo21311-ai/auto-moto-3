import { Bot, Building2, Car, FileText, Gauge, Lock, QrCode, ReceiptText, ScanLine, ShieldCheck, Smartphone, User, Wrench } from "lucide-react";
import Link from "next/link";
import { LocaleSwitcher } from "@/components/app/locale-switcher";
import { PlanCards } from "@/components/app/plan-cards";
import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { isSupabaseConfigured } from "@/lib/env";
import { FALLBACK_PLANS, TRIAL_DAYS } from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";
import type { Plan } from "@/lib/types";

async function loadPlansAndUser() {
  if (!isSupabaseConfigured) return { plans: FALLBACK_PLANS, signedIn: false };
  try {
    const supabase = await createClient();
    const [{ data }, { data: { user } }] = await Promise.all([supabase.from("plans").select("*").order("sort_order"), supabase.auth.getUser()]);
    return { plans: (data?.length ? data : FALLBACK_PLANS) as Plan[], signedIn: !!user };
  } catch {
    return { plans: FALLBACK_PLANS, signedIn: false };
  }
}

export default async function Landing() {
  const { t, locale } = await getI18n();
  const L = t.landing;
  const { plans, signedIn } = await loadPlansAndUser();

  const features = [
    { Icon: Car, ...L.features.vehicles },
    { Icon: Wrench, ...L.features.maintenance },
    { Icon: ReceiptText, ...L.features.expenses },
    { Icon: FileText, ...L.features.documents },
    { Icon: QrCode, ...L.features.qr },
    { Icon: Bot, ...L.features.ai },
  ];

  return (
    <div className="bg-surface">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-navy-900/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/"><Logo inverted /></Link>
          <nav className="hidden items-center gap-7 text-[14px] font-medium text-navy-300 md:flex">
            <a href="#features" className="hover:text-white">{L.nav.features}</a>
            <a href="#pricing" className="hover:text-white">{L.nav.pricing}</a>
            <a href="#faq" className="hover:text-white">{L.nav.faq}</a>
          </nav>
          <div className="flex items-center gap-3">
            <LocaleSwitcher tone="dark" className="hidden sm:inline-flex" />
            {signedIn ? (
              <ButtonLink href="/dashboard" size="sm">{L.nav.dashboard}</ButtonLink>
            ) : (
              <>
                <Link href="/login" className="hidden text-[14px] font-semibold text-white hover:underline sm:inline">{L.nav.login}</Link>
                <ButtonLink href="/signup" size="sm">{L.nav.signup}</ButtonLink>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-navy-900 text-white">
        <div className="pointer-events-none absolute -start-32 top-10 h-[420px] w-[420px] rounded-full bg-[#1f5cff] opacity-25 blur-[120px] float" aria-hidden />
        <div className="pointer-events-none absolute -end-24 -bottom-24 h-[380px] w-[380px] rounded-full bg-[#8b3df0] opacity-25 blur-[120px] float [animation-delay:-3s]" aria-hidden />
        <div className="mx-auto grid max-w-[1200px] gap-12 px-4 pb-20 pt-16 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:pb-28 lg:pt-24">
          <div>
            <p className="text-[13px] font-semibold uppercase tracking-[0.16em] text-electric-500">{t.brand.tagline}</p>
            <h1 className="animate-page mt-4 text-[40px] font-bold leading-[1.05] tracking-tight sm:text-[60px]">{L.heroTitle.split(" ").slice(0, -1).join(" ")} <span className="bg-[linear-gradient(90deg,#7b9cff,#b38cff)] bg-clip-text text-transparent">{L.heroTitle.split(" ").slice(-1)}</span></h1>
            <p className="mt-5 max-w-[52ch] text-[17px] leading-relaxed text-navy-300">{L.heroSubtitle}</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/signup" size="lg">{L.heroCta}</ButtonLink>
              <a href="#pricing" className="inline-flex h-12 items-center justify-center rounded-[10px] border border-white/20 px-6 text-[15px] font-semibold text-white hover:bg-white/5">{L.heroSecondary}</a>
            </div>
            <p className="mt-4 text-[13px] text-navy-300">{fmt(L.heroNote, { days: TRIAL_DAYS })}</p>
          </div>

          {/* AutoScan illustration (clearly labelled: the module ships in phase 2) */}
          <div id="autoscan" className="relative">
            <div className="animate-page rounded-[24px] border border-white/10 bg-navy-800/60 p-5 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.6)] backdrop-blur [animation-delay:0.1s] sm:p-6">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-2 text-[14px] font-semibold"><ScanLine className="h-4 w-4 text-electric-500" />AutoScan</p>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-navy-300">{L.scanDemo.badge}</span>
              </div>
              <div className="relative mt-4 flex aspect-[16/9] items-center justify-center overflow-hidden rounded-[14px] bg-navy-950">
                <div className="absolute inset-6 rounded-[10px] border-2 border-dashed border-electric-500/50" aria-hidden />
                <span className="plate relative text-[26px] sm:text-[32px]" style={{ borderWidth: 3 }}>AB-123-CD</span>
                <div className="scan-line absolute inset-x-10 top-1/2 h-0.5 bg-electric-500/80 shadow-[0_0_16px_2px_rgba(61,116,255,0.7)]" aria-hidden />
              </div>
              <ol className="mt-4 grid gap-2 text-[13px] sm:grid-cols-3">
                {[L.scanDemo.step1, L.scanDemo.step2, L.scanDemo.step3].map((s, i) => (
                  <li key={s} className="flex items-center gap-2 rounded-[10px] bg-white/5 px-3 py-2 text-navy-100">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-electric-600 text-[11px] font-bold">{i + 1}</span>{s}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* Audiences */}
      <section className="border-b border-line">
        <div className="mx-auto grid max-w-[1200px] gap-6 px-4 py-12 sm:px-6 md:grid-cols-[200px_repeat(3,minmax(0,1fr))] md:items-center">
          <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-mute">{L.audiences.title}</p>
          {[{ Icon: User, text: L.audiences.individual, label: t.auth.accountTypes.individual }, { Icon: Wrench, text: L.audiences.garage, label: t.auth.accountTypes.garage }, { Icon: Building2, text: L.audiences.fleet, label: t.auth.accountTypes.fleet }].map(({ Icon, text, label }) => (
            <div key={label} className="flex gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-navy-100 text-navy-700"><Icon className="h-5 w-5" /></span>
              <div><p className="text-[15px] font-semibold text-ink">{label}</p><p className="text-[14px] text-mute">{text}</p></div>
            </div>
          ))}
        </div>
      </section>

      {/* Product preview */}
      <section className="relative px-4 pt-14 sm:px-6">
        <figure className="animate-page mx-auto max-w-[1100px] [animation-delay:0.2s]">
          <div className="overflow-hidden rounded-[20px] border border-line bg-surface shadow-[0_40px_100px_-40px_rgb(10_26_63/0.55)]">
            <div className="flex items-center gap-1.5 border-b border-line bg-canvas px-4 py-2.5" aria-hidden>
              <span className="h-3 w-3 rounded-full bg-[#ff5f57]" /><span className="h-3 w-3 rounded-full bg-[#febc2e]" /><span className="h-3 w-3 rounded-full bg-[#28c840]" />
              <span className="ms-3 rounded-[6px] bg-surface px-3 py-0.5 text-[12px] text-mute">app.autocare-os</span>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/dashboard.jpg" alt={t.ui.previewTitle} className="block w-full" loading="lazy" width={1440} height={900} />
          </div>
          <figcaption className="mt-3 text-center text-[12.5px] text-mute">{t.ui.previewCaption}</figcaption>
        </figure>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-[1200px] px-4 pb-4 pt-20 sm:px-6">
        <h2 className="text-center text-[30px] font-bold tracking-tight text-navy-900 sm:text-[38px]">{t.ui.how.title}</h2>
        <ol className="stagger mt-10 grid gap-5 md:grid-cols-3">
          {t.ui.how.steps.map((step, i) => (
            <li key={step.title} className="lift relative rounded-[20px] border border-line bg-surface p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand text-[18px] font-bold text-white shadow-[0_10px_24px_-10px_rgb(91_76_240/0.9)]">{i + 1}</span>
              <h3 className="mt-4 text-[18px] font-semibold text-ink">{step.title}</h3>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-soft">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* AutoScan explanation */}
      <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
        <div className="max-w-[640px]">
          <h2 className="text-[30px] font-bold tracking-tight text-navy-900 sm:text-[38px]">{L.scanDemo.title}</h2>
          <p className="mt-4 text-[16px] leading-relaxed text-ink-soft">{L.scanDemo.body}</p>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="bg-canvas py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <h2 className="text-[30px] font-bold tracking-tight text-navy-900 sm:text-[38px]">{L.featuresTitle}</h2>
          <div className="stagger mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ Icon, title, body }) => (
              <div key={title} className="lift rounded-[18px] border border-line bg-surface p-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-brand text-white shadow-[0_8px_20px_-8px_rgb(91_76_240/0.8)]"><Icon className="h-5 w-5" /></span>
                <h3 className="mt-4 text-[17px] font-semibold text-ink">{title}</h3>
                <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-soft">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
        <h2 className="text-[30px] font-bold tracking-tight text-navy-900 sm:text-[38px]">{L.benefitsTitle}</h2>
        <div className="mt-10 grid gap-8 md:grid-cols-3">
          {[{ Icon: ShieldCheck, ...L.benefits.secure }, { Icon: Lock, ...L.benefits.honest }, { Icon: Smartphone, ...L.benefits.everywhere }].map(({ Icon, title, body }) => (
            <div key={title}>
              <Icon className="h-6 w-6 text-success-600" aria-hidden />
              <h3 className="mt-3 text-[17px] font-semibold text-ink">{title}</h3>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-soft">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="bg-canvas py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
          <h2 className="text-[30px] font-bold tracking-tight text-navy-900 sm:text-[38px]">{L.pricingTitle}</h2>
          <p className="mt-2 text-[16px] text-ink-soft">{L.pricingSubtitle}</p>
          <div className="mt-10">
            <PlanCards plans={plans} t={t} locale={locale} footer={(p) => <ButtonLink href="/signup" className="w-full" variant={p.id === "pro" ? "primary" : "secondary"}>{L.heroCta}</ButtonLink>} />
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-[860px] px-4 py-20 sm:px-6">
        <h2 className="text-[30px] font-bold tracking-tight text-navy-900 sm:text-[38px]">{L.faqTitle}</h2>
        <div className="mt-8 divide-y divide-line border-y border-line">
          {L.faq.map((item) => (
            <details key={item.q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-semibold text-ink">
                {item.q}
                <span className="text-[20px] text-mute transition-transform group-open:rotate-45" aria-hidden>+</span>
              </summary>
              <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="bg-navy-900">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start gap-6 px-4 py-16 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <Gauge className="h-10 w-10 text-electric-500" aria-hidden />
            <h2 className="text-[26px] font-bold tracking-tight text-white sm:text-[32px]">{L.ctaTitle}</h2>
          </div>
          <ButtonLink href="/signup" size="lg">{L.heroCta}</ButtonLink>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-navy-950">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-4 py-8 text-[13px] text-navy-300 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <Logo inverted />
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2" aria-label="Legal">
            <Link href="/legal/notice" className="hover:text-white">{t.legal.notice}</Link>
            <Link href="/legal/privacy" className="hover:text-white">{t.legal.privacy}</Link>
            <Link href="/legal/terms" className="hover:text-white">{t.legal.terms}</Link>
            <Link href="/contact" className="hover:text-white">{t.xSupport.contactTitle}</Link>
          </nav>
          <div className="flex items-center gap-5">
            <LocaleSwitcher tone="dark" />
            <span>{fmt(L.footer, { year: new Date().getFullYear() })}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
