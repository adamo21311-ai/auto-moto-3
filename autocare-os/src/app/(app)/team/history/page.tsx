import { History } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SubNav } from "@/components/app/sub-nav";
import { Card, PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate } from "@/i18n/format";
import { getAppContext } from "@/lib/context";
import { can } from "@/lib/types";

const PAGE = 50;
const HIDDEN_FIELDS = new Set(["updated_at", "plate_normalized", "mileage_updated_at", "search"]);

export async function generateMetadata() {
  return { title: (await getI18n()).t.xHistory.title };
}

/** Organization-wide activity log (written by database triggers, readable by staff only). */
export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role) && ctx.role !== "viewer") redirect("/settings");
  const h = t.xHistory;
  const before = Number((await searchParams).before);

  let q = ctx.supabase.from("audit_logs").select("id, actor_id, action, entity, vehicle_id, changes, created_at").eq("organization_id", ctx.org.id).order("id", { ascending: false }).limit(PAGE);
  if (Number.isFinite(before) && before > 0) q = q.lt("id", before);
  const { data } = await q;
  const rows = (data ?? []) as Array<{ id: number; actor_id: string | null; action: "insert" | "update" | "delete"; entity: string; vehicle_id: string | null; changes: Record<string, unknown> | null; created_at: string }>;

  const actorIds = [...new Set(rows.map((r) => r.actor_id).filter((x): x is string => !!x))];
  const vehicleIds = [...new Set(rows.map((r) => r.vehicle_id).filter((x): x is string => !!x))];
  const [{ data: people }, { data: vehicles }] = await Promise.all([
    actorIds.length ? ctx.supabase.from("profiles").select("id, full_name, email").in("id", actorIds) : Promise.resolve({ data: [] }),
    vehicleIds.length ? ctx.supabase.from("vehicles").select("id, plate").in("id", vehicleIds) : Promise.resolve({ data: [] }),
  ]);
  const who = new Map((people ?? []).map((p: { id: string; full_name: string | null; email: string | null }) => [p.id, p.full_name || p.email || h.someone]));
  const plate = new Map((vehicles ?? []).map((v: { id: string; plate: string }) => [v.id, v.plate]));
  // A deleted vehicle keeps its plate in the logged row.
  const plateOf = (r: (typeof rows)[number]) => (r.vehicle_id && plate.get(r.vehicle_id)) || (r.action === "delete" && typeof r.changes?.plate === "string" ? r.changes.plate : null);

  return (
    <div className="mx-auto max-w-[960px]">
      <PageHeader sub={<SubNav group="account" />} title={h.title} description={h.help} />
      <Card>
        {rows.length === 0 ? <EmptyState icon={<History className="h-5 w-5" />} title={h.empty} /> : (
          <ul className="divide-y divide-line">
            {rows.map((r) => {
              const fields = r.action === "update" && r.changes ? Object.keys(r.changes).filter((k) => !HIDDEN_FIELDS.has(k)) : [];
              const p = plateOf(r);
              return (
                <li key={r.id} className="flex flex-col gap-0.5 px-5 py-3 sm:flex-row sm:items-center sm:gap-4">
                  <span className="w-40 shrink-0 text-[12.5px] text-mute">{formatDate(r.created_at, locale, { dateStyle: "short", timeStyle: "short" })}</span>
                  <p className="min-w-0 flex-1 text-[14px] text-ink">
                    <strong className="font-semibold">{r.actor_id ? who.get(r.actor_id) ?? h.someone : h.system}</strong>{" "}
                    {h.actions[r.action]} {h.entities[r.entity] ?? r.entity}
                    {p ? <> <span className="plate ms-1 align-middle text-[11px]">{p}</span></> : null}
                    {fields.length ? <span className="block truncate text-[12.5px] text-mute">{fmt(h.fields, { list: fields.join(", ") })}</span> : null}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {rows.length === PAGE ? (
        <div className="mt-4"><Link href={`/team/history?before=${rows[rows.length - 1].id}`} className="text-[14px] font-semibold text-electric-600">{h.older}</Link></div>
      ) : null}
    </div>
  );
}
