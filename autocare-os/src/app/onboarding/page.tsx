import Link from "next/link";
import { redirect } from "next/navigation";
import { LocaleSwitcher } from "@/components/app/locale-switcher";
import { Card } from "@/components/ui/card";
import { Logo } from "@/components/ui/logo";
import { getI18n } from "@/i18n/server";
import { requireUser } from "@/lib/context";
import { OnboardingForm } from "./form";

export async function generateMetadata() {
  return { title: (await getI18n()).t.onboarding.title };
}

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { t } = await getI18n();
  const { supabase, user } = await requireUser();
  const { count } = await supabase.from("organization_members").select("organization_id", { count: "exact", head: true }).eq("user_id", user.id);
  const wantsNew = (await searchParams).new === "1";
  if ((count ?? 0) > 0 && !wantsNew) redirect("/dashboard");

  return (
    <div className="min-h-dvh px-4 py-6 sm:px-8">
      <div className="flex items-center justify-between">
        <Link href={count ? "/dashboard" : "/"}><Logo /></Link>
        <LocaleSwitcher />
      </div>
      <div className="mx-auto max-w-[640px] py-12">
        <h1 className="text-[26px] font-bold tracking-tight text-navy-900">{t.onboarding.title}</h1>
        <p className="mt-1 text-[14.5px] text-mute">{t.onboarding.subtitle}</p>
        <Card className="mt-6 p-6"><OnboardingForm /></Card>
      </div>
    </div>
  );
}
