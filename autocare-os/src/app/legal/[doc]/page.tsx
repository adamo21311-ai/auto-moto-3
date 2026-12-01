import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LocaleSwitcher } from "@/components/app/locale-switcher";
import { Notice } from "@/components/ui/feedback";
import { Logo } from "@/components/ui/logo";
import { legalEn } from "@/content/legal.en";
import { legalFr } from "@/content/legal.fr";
import { getI18n } from "@/i18n/server";
import { legalInfo } from "@/lib/legal";

const DOCS = ["notice", "privacy", "terms"] as const;
type Doc = (typeof DOCS)[number];

async function load(doc: string) {
  if (!DOCS.includes(doc as Doc)) return null;
  const { t, locale } = await getI18n();
  const info = legalInfo(t.legal.placeholder);
  return { t, doc: (locale === "fr" ? legalFr(info) : legalEn(info))[doc as Doc], incomplete: Object.values(info).some((v) => v.startsWith("[")) };
}

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  const data = await load((await params).doc);
  return { title: data?.doc.title };
}

export default async function LegalPage({ params }: { params: Promise<{ doc: string }> }) {
  const data = await load((await params).doc);
  if (!data) notFound();
  const { t, doc, incomplete } = data;
  return (
    <div className="min-h-dvh bg-surface px-4 py-6 sm:px-8">
      <div className="mx-auto flex max-w-[760px] items-center justify-between">
        <Link href="/"><Logo /></Link>
        <LocaleSwitcher />
      </div>
      <article className="mx-auto max-w-[760px] py-10">
        <Link href="/" className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-mute hover:text-ink"><ArrowLeft className="h-4 w-4" />{t.legal.back}</Link>
        <h1 className="text-[30px] font-bold tracking-tight text-navy-900">{doc.title}</h1>
        {incomplete ? <Notice tone="warning" className="mt-4">{t.legal.template}</Notice> : null}
        {doc.sections.map((s) => (
          <section key={s.title} className="mt-8">
            <h2 className="text-[18px] font-semibold text-ink">{s.title}</h2>
            {s.body.map((p, i) => <p key={i} className="mt-2 text-[15px] leading-relaxed text-ink-soft">{p}</p>)}
          </section>
        ))}
        <nav className="mt-12 flex flex-wrap gap-4 border-t border-line pt-6 text-[14px]">
          {DOCS.map((d) => <Link key={d} href={`/legal/${d}`} className="font-semibold text-electric-600 hover:underline">{t.legal[d]}</Link>)}
        </nav>
      </article>
    </div>
  );
}
