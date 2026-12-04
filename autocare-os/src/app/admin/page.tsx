import { Card } from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import { formatMoney } from "@/i18n/format";
import { requirePlatformAdmin } from "@/lib/platform-admin";

export const dynamic = "force-dynamic";

export default async function AdminOverview() {
  const { admin } = await requirePlatformAdmin();
  const { t, locale } = await getI18n();
  if (!admin) return null;
  const a = t.xAdmin;
  const d30 = new Date(Date.now() - 30 * 86400000).toISOString();
  const d1 = new Date(Date.now() - 86400000).toISOString();
  const count = (q: PromiseLike<{ count: number | null }>) => Promise.resolve(q).then((r) => r.count ?? 0);
  const [orgs, vehicles, users, tickets, errors, { data: subs }, { data: plans }, { data: usage }] = await Promise.all([
    count(admin.from("organizations").select("id", { count: "exact", head: true })),
    count(admin.from("vehicles").select("id", { count: "exact", head: true }).is("archived_at", null)),
    count(admin.from("profiles").select("id", { count: "exact", head: true })),
    count(admin.from("support_tickets").select("id", { count: "exact", head: true }).neq("status", "closed")),
    count(admin.from("error_logs").select("id", { count: "exact", head: true }).gte("created_at", d1)),
    admin.from("subscriptions").select("plan_id, status, billing_interval, stripe_subscription_id"),
    admin.from("plans").select("id, price_cents, price_yearly_cents, currency"),
    admin.from("usage_events").select("feature, units").gte("created_at", d30).limit(100000),
  ]);
  const planById = new Map((plans ?? []).map((p) => [p.id, p]));
  const rows = subs ?? [];
  // MRR: paying (Stripe-backed) active subscriptions; yearly prices spread over 12 months.
  const mrr = rows.filter((s) => s.status === "active" && s.stripe_subscription_id).reduce((sum, s) => {
    const p = planById.get(s.plan_id);
    if (!p) return sum;
    return sum + (s.billing_interval === "year" && p.price_yearly_cents ? p.price_yearly_cents / 12 : p.price_cents) / 100;
  }, 0);
  const ai = (usage ?? []).filter((u) => u.feature.startsWith("ai_"));
  const stats: Array<[string, string | number, boolean?]> = [
    [a.stats.orgs, orgs],
    [a.stats.active, rows.filter((s) => s.status === "active").length],
    [a.stats.trialing, rows.filter((s) => s.status === "trialing").length],
    [a.stats.pastDue, rows.filter((s) => s.status === "past_due" || s.status === "unpaid").length, true],
    [a.stats.mrr, formatMoney(mrr, plans?.[0]?.currency ?? "EUR", locale)],
    [a.stats.vehicles, vehicles],
    [a.stats.users, users],
    [a.stats.ai, ai.length],
    [a.stats.aiTokens, ai.reduce((s, u) => s + u.units, 0).toLocaleString(locale)],
    [a.stats.scans, (usage ?? []).filter((u) => u.feature === "autoscan_read").length],
    [a.stats.tickets, tickets, true],
    [a.stats.errors, errors, true],
  ];
  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-tight text-ink">{a.nav.overview}</h1>
      <p className="mt-1 text-[14px] text-mute">{a.lead}</p>
      <div className="stagger mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map(([label, value, alert]) => (
          <Card key={label} className="p-4">
            <p className="text-[12.5px] font-medium text-mute">{label}</p>
            <p className={`tnum mt-1 text-[24px] font-bold ${alert && Number(value) > 0 ? "text-danger-700" : "text-navy-900"}`} data-stat={label}>{value}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
