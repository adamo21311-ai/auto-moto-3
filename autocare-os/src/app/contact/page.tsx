import { ArrowLeft, Mail } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LocaleSwitcher } from "@/components/app/locale-switcher";
import { SupportForm } from "@/components/support/support-form";
import { Logo } from "@/components/ui/logo";
import { getI18n } from "@/i18n/server";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.xSupport.contactTitle };
}

export default async function ContactPage() {
  const { t } = await getI18n();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return (
    <div className="min-h-dvh bg-canvas px-4 py-6 sm:px-8">
      <div className="mx-auto flex max-w-[760px] items-center justify-between">
        <Link href="/"><Logo /></Link>
        <LocaleSwitcher />
      </div>
      <main className="mx-auto max-w-[760px] py-10">
        <Link href="/" className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-mute hover:text-ink"><ArrowLeft className="h-4 w-4" />{t.legal.back}</Link>
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-brand text-white"><Mail className="h-5 w-5" /></span>
          <h1 className="text-[30px] font-bold tracking-tight text-ink">{t.xSupport.contactTitle}</h1>
        </div>
        <p className="mt-2 text-[15.5px] text-ink-soft">{t.xSupport.contactLead}</p>
        <div className="mt-6 rounded-[20px] border border-line bg-surface p-5 shadow-[var(--shadow-card)] sm:p-7">
          <SupportForm signedIn={!!user} />
        </div>
      </main>
    </div>
  );
}
