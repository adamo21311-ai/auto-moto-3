import { SubNav } from "@/components/app/sub-nav";
import { Pencil, UserRound } from "lucide-react";
import Link from "next/link";
import { Upsell } from "@/components/app/feature-gate";
import { Flash } from "@/components/app/flash";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate } from "@/i18n/format";
import { getAppContext } from "@/lib/context";
import { hasFeature } from "@/lib/features";
import { can } from "@/lib/types";
import { createDriver } from "./actions";
import { DriverForm } from "./driver-form";

export async function generateMetadata() {
  return { title: (await getI18n()).t.drivers.title };
}

export default async function DriversPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const sp = await searchParams;
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  const d = t.drivers;
  if (!hasFeature(ctx.subscription, "drivers")) return (<><PageHeader sub={<SubNav group="fleet" />} title={d.title} description={t.simple.pageHelp.drivers} /><Upsell feature="drivers" t={t} /></>);

  const [{ data: drivers }, { data: vehicles }] = await Promise.all([
    ctx.supabase.from("drivers").select("id, full_name, email, phone, license_expires_at").eq("organization_id", ctx.org.id).order("full_name"),
    ctx.supabase.from("vehicles").select("driver_id").eq("organization_id", ctx.org.id).is("archived_at", null).not("driver_id", "is", null),
  ]);
  const counts = new Map<string, number>();
  for (const v of vehicles ?? []) counts.set(v.driver_id as string, (counts.get(v.driver_id as string) ?? 0) + 1);
  const today = new Date().toISOString().slice(0, 10);
  const writer = can.writeFleet(ctx.role);

  return (
    <div className="mx-auto max-w-[960px]">
      <PageHeader sub={<SubNav group="fleet" />} title={d.title} description={t.simple.pageHelp.drivers} />
      <Flash saved={sp.saved} t={t} />
      {writer ? <Card className="mb-6"><CardHeader title={d.add} /><div className="p-5"><DriverForm action={createDriver} submitLabel={d.add} /></div></Card> : null}
      <Card>
        {drivers?.length ? (
          <ul className="divide-y divide-line">
            {drivers.map((dr) => (
              <li key={dr.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-navy-100 text-[13px] font-bold text-navy-700">{dr.full_name.slice(0, 1).toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold text-ink">{dr.full_name}</p>
                  <p className="truncate text-[12.5px] text-mute">{[dr.email, dr.phone, fmt(d.vehicles, { count: counts.get(dr.id) ?? 0 })].filter(Boolean).join(" · ")}</p>
                </div>
                {dr.license_expires_at ? <Badge tone={dr.license_expires_at < today ? "danger" : "neutral"}>{dr.license_expires_at < today ? d.licenseExpired : formatDate(dr.license_expires_at, locale)}</Badge> : null}
                {writer ? <Link href={`/drivers/${dr.id}`} className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-mute hover:bg-canvas hover:text-ink" aria-label={t.common.edit}><Pencil className="h-4 w-4" /></Link> : null}
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={<UserRound className="h-5 w-5" />} title={d.empty} />}
      </Card>
    </div>
  );
}
