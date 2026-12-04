import { Card, CardHeader } from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import { requirePlatformAdmin } from "@/lib/platform-admin";

export const dynamic = "force-dynamic";
const TABLES = ["vehicles", "maintenance_records", "expenses", "vehicle_documents", "vehicle_reports"] as const;

export default async function AdminUsage() {
  const { admin } = await requirePlatformAdmin();
  const { t, locale } = await getI18n();
  if (!admin) return null;
  const a = t.xAdmin;
  const d30 = new Date(Date.now() - 30 * 86400000);
  const d7 = Date.now() - 7 * 86400000;
  const [{ data: events }, ...created] = await Promise.all([
    admin.from("usage_events").select("feature, units, organization_id, created_at").gte("created_at", d30.toISOString()).limit(100000),
    ...TABLES.map((tb) => admin.from(tb).select("id", { count: "exact", head: true }).gte("created_at", d30.toISOString())),
  ]);
  const byFeature = new Map<string, { d7: number; d30: number; units: number; orgs: Set<string> }>();
  for (const e of events ?? []) {
    const row = byFeature.get(e.feature) ?? { d7: 0, d30: 0, units: 0, orgs: new Set<string>() };
    row.d30++;
    if (new Date(e.created_at).getTime() >= d7) row.d7++;
    row.units += e.units;
    row.orgs.add(e.organization_id);
    byFeature.set(e.feature, row);
  }
  const n = (v: number) => v.toLocaleString(locale);
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[26px] font-bold tracking-tight text-ink">{a.nav.usage}</h1>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-[13.5px]">
          <thead className="border-b border-line text-mute">
            <tr><th className="p-3">{a.usageCols.feature}</th><th className="p-3 text-right">{a.usageCols.d7}</th><th className="p-3 text-right">{a.usageCols.d30}</th><th className="p-3 text-right">{a.usageCols.orgs}</th><th className="p-3 text-right">{a.usageCols.units}</th></tr>
          </thead>
          <tbody>
            {Object.keys(a.features).map((f) => {
              const r = byFeature.get(f);
              return (
                <tr key={f} className="border-b border-line last:border-0" data-feature={f}>
                  <td className="p-3 text-ink">{a.features[f]}</td>
                  <td className="tnum p-3 text-right">{n(r?.d7 ?? 0)}</td>
                  <td className="tnum p-3 text-right font-semibold">{n(r?.d30 ?? 0)}</td>
                  <td className="tnum p-3 text-right">{n(r?.orgs.size ?? 0)}</td>
                  <td className="tnum p-3 text-right">{n(r?.units ?? 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <Card>
        <CardHeader title={a.created} />
        <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-5">
          {TABLES.map((tb, i) => (
            <div key={tb}>
              <p className="text-[12.5px] text-mute">{a.createdRows[tb]}</p>
              <p className="tnum text-[22px] font-bold text-navy-900">{n(created[i].count ?? 0)}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
