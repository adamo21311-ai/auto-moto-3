import { SubNav } from "@/components/app/sub-nav";
import Link from "next/link";
import { Upsell } from "@/components/app/feature-gate";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Badge, Notice } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { formatDate } from "@/i18n/format";
import { getAppContext } from "@/lib/context";
import { hasFeature } from "@/lib/features";
import { getPlateRecognizer } from "@/lib/providers/plate";
import { vehicleLookupProvider } from "@/lib/providers/vehicle-lookup";
import { can } from "@/lib/types";
import { Scanner } from "./scanner";

export async function generateMetadata() {
  return { title: (await getI18n()).t.autoscan.title };
}

export default async function AutoScanPage() {
  const { t, locale } = await getI18n();
  const { supabase, org, role, subscription } = await getAppContext();
  const a = t.autoscan;

  if (!hasFeature(subscription, "autoscan")) {
    return (<><PageHeader sub={<SubNav group="fleet" />} title={a.title} description={a.subtitle} /><Upsell feature="autoscan" t={t} /></>);
  }

  const recognizer = getPlateRecognizer();
  const { data: rows } = await supabase
    .from("scan_history")
    .select("id, plate_detected, plate_confirmed, ocr_provider, lookup_status, vehicle_id, created_at")
    .eq("organization_id", org.id)
    .order("created_at", { ascending: false })
    .limit(10);
  const history = (rows ?? []) as Array<{ id: string; plate_detected: string | null; plate_confirmed: string | null; ocr_provider: string | null; lookup_status: string | null; vehicle_id: string | null; created_at: string }>;

  return (
    <div className="mx-auto grid max-w-[1100px] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        <PageHeader sub={<SubNav group="fleet" />} title={a.title} description={a.subtitle} />
        {can.writeFleet(role) ? (
          <Scanner providerMode={!recognizer ? "none" : recognizer.id === "demo" ? "demo" : "live"} lookupConfigured={!!vehicleLookupProvider()} />
        ) : (
          <Notice tone="info">{t.upsell.readOnly}</Notice>
        )}
      </div>
      <Card className="self-start lg:mt-[76px]">
        <CardHeader title={a.history} />
        {history.length === 0 ? (
          <p className="px-5 py-6 text-[14px] text-mute">{a.historyEmpty}</p>
        ) : (
          <ul className="divide-y divide-line">
            {history.map((h) => {
              const plate = h.plate_confirmed ?? h.plate_detected;
              const body = (
                <div className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    {plate ? <span className="plate text-[12.5px]">{plate}</span> : <span className="text-[13px] text-mute">—</span>}
                    <p className="mt-1 text-[12px] text-mute">{formatDate(h.created_at, locale, { dateStyle: "short", timeStyle: "short" })} · {h.ocr_provider === "manual" ? a.manual : h.ocr_provider}</p>
                  </div>
                  {h.vehicle_id ? <Badge tone="success">{a.linked}</Badge> : null}
                </div>
              );
              return <li key={h.id}>{h.vehicle_id ? <Link href={`/vehicles/${h.vehicle_id}`} className="block hover:bg-canvas">{body}</Link> : body}</li>;
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
