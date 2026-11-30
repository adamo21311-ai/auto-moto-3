import { NextResponse, type NextRequest } from "next/server";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { toCsv } from "@/lib/csv";
import { hasFeature } from "@/lib/features";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  if (!hasFeature(ctx.subscription, "exports")) return NextResponse.json({ error: t.moduleErrors.featureNotInPlan }, { status: 403 });
  const sep = locale === "fr" ? ";" : ",";
  const num = (n: number | null) => (n == null ? "" : locale === "fr" ? String(n).replace(".", ",") : String(n));
  let rows: Array<Array<string | number | null>>;

  if (kind === "vehicles") {
    const { data } = await ctx.supabase.from("vehicles").select("plate, vin, brand, model, version, engine, fuel, power_hp, year, first_registration_date, purchase_date, mileage, status, owner_name, archived_at").eq("organization_id", ctx.org.id).order("plate");
    const f = t.vehicles.fields;
    rows = [[f.plate, f.vin, f.brand, f.model, f.version, f.engine, f.fuel, f.power, f.year, f.firstRegistration, f.purchaseDate, f.mileage, f.status, f.owner, t.vehicles.archived],
      ...(data ?? []).map((v) => [v.plate, v.vin, v.brand, v.model, v.version, v.engine, v.fuel ? t.vehicles.fuels[v.fuel as keyof typeof t.vehicles.fuels] : null, v.power_hp, v.year, v.first_registration_date, v.purchase_date, v.mileage, t.vehicles.statuses[v.status as keyof typeof t.vehicles.statuses], v.owner_name, v.archived_at ? t.common.yes : t.common.no])];
  } else if (kind === "maintenance") {
    const { data } = await ctx.supabase.from("maintenance_records").select("performed_at, kind, title, description, mileage, cost, garage_name, next_due_date, next_due_mileage, vehicle:vehicles(plate)").eq("organization_id", ctx.org.id).order("performed_at", { ascending: false });
    const f = t.maintenance.fields;
    rows = [[f.performedAt, f.vehicle, f.kind, f.title, f.description, f.mileage, `${f.cost} (${ctx.org.currency})`, f.garage, f.nextDueDate, f.nextDueMileage],
      ...((data ?? []) as unknown as Array<Record<string, unknown> & { vehicle: { plate: string } | null }>).map((m) => [m.performed_at as string, m.vehicle?.plate ?? null, t.maintenanceKinds[m.kind as keyof typeof t.maintenanceKinds], m.title as string | null, m.description as string | null, m.mileage as number | null, num(m.cost as number | null), m.garage_name as string | null, m.next_due_date as string | null, m.next_due_mileage as number | null])];
  } else if (kind === "expenses") {
    const sp = req.nextUrl.searchParams;
    let q = ctx.supabase.from("expenses").select("spent_at, category, amount, currency, description, vehicle:vehicles(plate)").eq("organization_id", ctx.org.id).order("spent_at", { ascending: false });
    if (sp.get("vehicle") && /^[0-9a-f-]{36}$/.test(sp.get("vehicle")!)) q = q.eq("vehicle_id", sp.get("vehicle")!);
    if (sp.get("category")) q = q.eq("category", sp.get("category")!);
    const period = sp.get("period");
    const d = new Date();
    const from = period === "3m" ? new Date(d.getFullYear(), d.getMonth() - 2, 1) : period === "ytd" ? new Date(d.getFullYear(), 0, 1) : period === "12m" ? new Date(d.getFullYear(), d.getMonth() - 11, 1) : null;
    if (from) q = q.gte("spent_at", `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-01`);
    const { data } = await q;
    const f = t.expenses.fields;
    rows = [[f.date, f.vehicle, f.category, f.amount, "Currency", f.description],
      ...((data ?? []) as unknown as Array<Record<string, unknown> & { vehicle: { plate: string } | null }>).map((e) => [e.spent_at as string, e.vehicle?.plate ?? null, t.expenseCategories[e.category as keyof typeof t.expenseCategories], num(Number(e.amount)), e.currency as string, e.description as string | null])];
  } else {
    return NextResponse.json({ error: "unknown export" }, { status: 404 });
  }

  return new NextResponse(toCsv(rows, sep), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="autocare-${kind}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
