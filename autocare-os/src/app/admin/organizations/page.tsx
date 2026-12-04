import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge, Notice } from "@/components/ui/feedback";
import { Input } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate } from "@/i18n/format";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { setOrganizationDisabled } from "../actions";

export const dynamic = "force-dynamic";

export default async function AdminOrganizations({ searchParams }: { searchParams: Promise<{ q?: string; saved?: string; error?: string }> }) {
  const { admin } = await requirePlatformAdmin();
  const { t, locale } = await getI18n();
  if (!admin) return null;
  const sp = await searchParams;
  const a = t.xAdmin;
  const q = (sp.q ?? "").trim().slice(0, 80);
  let query = admin.from("organizations").select("id, name, account_type, country, created_at, created_by, disabled_at, disabled_reason").order("created_at", { ascending: false }).limit(100);
  if (q) query = query.ilike("name", `%${q.replace(/[%_]/g, "")}%`);
  const { data: orgs } = await query;
  const ids = (orgs ?? []).map((o) => o.id);
  const [{ data: subs }, { data: members }, { data: vehicles }] = ids.length
    ? await Promise.all([
        admin.from("subscriptions").select("organization_id, plan_id, status").in("organization_id", ids),
        admin.from("organization_members").select("organization_id, role, user_id").in("organization_id", ids),
        admin.from("vehicles").select("organization_id").in("organization_id", ids).is("archived_at", null),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const ownerIds = [...new Set((members ?? []).filter((m) => m.role === "owner").map((m) => m.user_id))];
  const { data: owners } = ownerIds.length ? await admin.from("profiles").select("id, email").in("id", ownerIds) : { data: [] };
  const ownerEmail = new Map((owners ?? []).map((p) => [p.id, p.email]));
  const sub = new Map((subs ?? []).map((s) => [s.organization_id, s]));
  const countBy = (rows: Array<{ organization_id: string }>) => rows.reduce((m, r) => m.set(r.organization_id, (m.get(r.organization_id) ?? 0) + 1), new Map<string, number>());
  const memberCount = countBy(members ?? []);
  const vehicleCount = countBy(vehicles ?? []);

  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-tight text-ink">{a.nav.organizations}</h1>
      {sp.saved ? <Notice tone="success" className="mt-4">{a.savedOk}</Notice> : null}
      {sp.error ? <Notice tone="danger" className="mt-4">{t.errors.generic}</Notice> : null}
      <form className="mt-4 flex max-w-md gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder={a.search} aria-label={a.search} />
        <button className={buttonClass("secondary")} aria-label={a.search}><Search className="h-4 w-4" /></button>
      </form>
      <div className="mt-5 flex flex-col gap-3">
        {(orgs ?? []).map((o) => {
          const s = sub.get(o.id);
          const owner = (members ?? []).find((m) => m.organization_id === o.id && m.role === "owner");
          return (
            <Card key={o.id} className="p-4" data-org={o.name}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[15.5px] font-semibold text-ink">
                    {o.name}
                    {o.disabled_at ? <Badge tone="danger">{fmt(a.disabledSince, { date: formatDate(o.disabled_at, locale) })}</Badge> : null}
                  </p>
                  <p className="mt-0.5 text-[13px] text-mute">
                    {t.auth.accountTypes[o.account_type as keyof typeof t.auth.accountTypes]} · {o.country ?? "—"} · {a.cols.created} {formatDate(o.created_at, locale)}
                    {owner ? <> · {a.cols.owner} {ownerEmail.get(owner.user_id) ?? "—"}</> : null}
                  </p>
                  <p className="mt-1.5 flex flex-wrap gap-2 text-[12.5px]">
                    <Badge>{a.cols.plan}: {s?.plan_id ?? "—"}</Badge>
                    {s ? <Badge tone={s.status === "active" ? "success" : s.status === "trialing" ? "info" : "warning"}>{t.billing.statuses[s.status as keyof typeof t.billing.statuses] ?? s.status}</Badge> : null}
                    <Badge>{a.cols.vehicles}: {vehicleCount.get(o.id) ?? 0}</Badge>
                    <Badge>{a.cols.members}: {memberCount.get(o.id) ?? 0}</Badge>
                  </p>
                  {o.disabled_reason ? <p className="mt-1.5 text-[13px] text-danger-700">{o.disabled_reason}</p> : null}
                </div>
                {o.disabled_at ? (
                  <form action={setOrganizationDisabled.bind(null, o.id, false)}>
                    <input type="hidden" name="q" value={q} />
                    <button className={buttonClass("secondary", "sm")}>{a.enable}</button>
                  </form>
                ) : (
                  <form action={setOrganizationDisabled.bind(null, o.id, true)} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="q" value={q} />
                    <Input name="reason" required maxLength={500} placeholder={a.reason} aria-label={a.reason} className="h-9 w-56 text-[13px]" />
                    <button className={buttonClass("danger", "sm")}>{a.disable}</button>
                  </form>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
