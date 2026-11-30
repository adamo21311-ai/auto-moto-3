import type { Metadata } from "next";
import { LocaleSwitcher } from "@/components/app/locale-switcher";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/feedback";
import { Logo } from "@/components/ui/logo";
import { getI18n } from "@/i18n/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { DriverReportForm } from "./form";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function DriverQrPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t } = await getI18n();
  let info: { plate: string; brand: string | null; model: string | null; organization_name: string; active: boolean } | undefined;
  if (isSupabaseConfigured && /^[\w-]{16,64}$/.test(token)) {
    const { data } = await (await createClient()).rpc("qr_public_info", { p_token: token });
    info = (data as (typeof info)[] | null)?.[0];
  }
  return (
    <div className="min-h-dvh px-4 py-5 sm:px-6">
      <div className="mx-auto flex max-w-[560px] items-center justify-between"><Logo /><LocaleSwitcher /></div>
      <div className="mx-auto max-w-[560px] py-8">
        {!info?.active ? (
          <Notice tone="danger">{t.driverForm.invalid}</Notice>
        ) : (
          <>
            <p className="text-[13px] font-semibold uppercase tracking-wide text-mute">{info.organization_name}</p>
            <h1 className="mt-1 flex flex-wrap items-center gap-3 text-[24px] font-bold tracking-tight text-navy-900">
              {t.driverForm.title}
              <span className="plate text-[16px]">{info.plate}</span>
            </h1>
            {info.brand || info.model ? <p className="mt-1 text-[14px] text-mute">{[info.brand, info.model].filter(Boolean).join(" ")}</p> : null}
            <p className="mt-3 text-[14px] text-ink-soft">{t.driverForm.intro}</p>
            <Card className="mt-6 p-5"><DriverReportForm token={token} /></Card>
          </>
        )}
      </div>
    </div>
  );
}
