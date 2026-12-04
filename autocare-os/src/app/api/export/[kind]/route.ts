import { NextResponse, type NextRequest } from "next/server";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate } from "@/i18n/format";
import { getAppContext } from "@/lib/context";
import { toCsv } from "@/lib/csv";
import { toPdf, toXlsx, type Cell, type Table } from "@/lib/export-formats";
import { hasFeature } from "@/lib/features";
import { logError, trackUsage } from "@/lib/monitoring";

export const dynamic = "force-dynamic";

type Format = "csv" | "xlsx" | "pdf";
const UUID = /^[0-9a-f-]{36}$/;

/**
 * Exports of the current organization's data, read with the user's own (RLS-scoped) client.
 * /api/export/{vehicles|maintenance|expenses}?format=csv|xlsx|pdf and /api/export/vehicle?id=…&format=pdf|xlsx
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  if (!hasFeature(ctx.subscription, "exports")) return NextResponse.json({ error: t.moduleErrors.featureNotInPlan }, { status: 403 });
  if (ctx.role === "driver") return NextResponse.json({ error: t.errors.forbidden }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const format: Format = sp.get("format") === "xlsx" ? "xlsx" : sp.get("format") === "pdf" ? "pdf" : kind === "vehicle" ? "pdf" : "csv";
  const cur = ctx.org.currency;
  const x = t.xExports;

  let title = x.reports[kind] ?? kind;
  let tables: Table[];

  if (kind === "vehicles") {
    const { data } = await ctx.supabase.from("vehicles").select("plate, vin, brand, model, version, engine, fuel, power_hp, year, first_registration_date, purchase_date, mileage, status, owner_name, archived_at").eq("organization_id", ctx.org.id).order("plate");
    const f = t.vehicles.fields;
    tables = [{
      header: [f.plate, f.vin, f.brand, f.model, f.version, f.engine, f.fuel, f.power, f.year, f.firstRegistration, f.purchaseDate, f.mileage, f.status, f.owner, t.vehicles.archived],
      numeric: [7, 8, 11],
      rows: (data ?? []).map((v) => [v.plate, v.vin, v.brand, v.model, v.version, v.engine, v.fuel ? t.vehicles.fuels[v.fuel as keyof typeof t.vehicles.fuels] : null, v.power_hp, v.year, v.first_registration_date, v.purchase_date, v.mileage, t.vehicles.statuses[v.status as keyof typeof t.vehicles.statuses], v.owner_name, v.archived_at ? t.common.yes : t.common.no]),
    }];
  } else if (kind === "maintenance") {
    const { data } = await ctx.supabase.from("maintenance_records").select("performed_at, kind, title, description, mileage, cost, garage_name, next_due_date, next_due_mileage, vehicle:vehicles(plate)").eq("organization_id", ctx.org.id).order("performed_at", { ascending: false });
    const f = t.maintenance.fields;
    const rows = (data ?? []) as unknown as Array<Record<string, unknown> & { vehicle: { plate: string } | null }>;
    tables = [{
      header: [f.performedAt, f.vehicle, f.kind, f.title, f.description, f.mileage, `${f.cost} (${cur})`, f.garage, f.nextDueDate, f.nextDueMileage],
      numeric: [5, 6, 9],
      rows: rows.map((m) => [m.performed_at as string, m.vehicle?.plate ?? null, t.maintenanceKinds[m.kind as keyof typeof t.maintenanceKinds], m.title as string | null, m.description as string | null, m.mileage as number | null, m.cost == null ? null : Number(m.cost), m.garage_name as string | null, m.next_due_date as string | null, m.next_due_mileage as number | null]),
      footer: [x.total, null, null, null, null, null, rows.reduce((s, m) => s + Number(m.cost ?? 0), 0), null, null, null],
    }];
  } else if (kind === "expenses") {
    let q = ctx.supabase.from("expenses").select("spent_at, category, amount, currency, description, vehicle:vehicles(plate)").eq("organization_id", ctx.org.id).order("spent_at", { ascending: false });
    if (sp.get("vehicle") && UUID.test(sp.get("vehicle")!)) q = q.eq("vehicle_id", sp.get("vehicle")!);
    if (sp.get("category")) q = q.eq("category", sp.get("category")!);
    const period = sp.get("period");
    const d = new Date();
    const from = period === "3m" ? new Date(d.getFullYear(), d.getMonth() - 2, 1) : period === "ytd" ? new Date(d.getFullYear(), 0, 1) : period === "12m" ? new Date(d.getFullYear(), d.getMonth() - 11, 1) : null;
    if (from) q = q.gte("spent_at", `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-01`);
    const { data } = await q;
    const f = t.expenses.fields;
    const rows = (data ?? []) as unknown as Array<Record<string, unknown> & { vehicle: { plate: string } | null }>;
    tables = [{
      header: [f.date, f.vehicle, f.category, f.amount, "Currency", f.description],
      numeric: [3],
      rows: rows.map((e) => [e.spent_at as string, e.vehicle?.plate ?? null, t.expenseCategories[e.category as keyof typeof t.expenseCategories], Number(e.amount), e.currency as string, e.description as string | null]),
      footer: [x.total, null, null, rows.reduce((s, e) => s + Number(e.amount), 0), cur, null],
    }];
  } else if (kind === "vehicle") {
    const id = sp.get("id") ?? "";
    if (!UUID.test(id)) return NextResponse.json({ error: t.errors.notFound }, { status: 404 });
    const [{ data: v }, { data: maint }, { data: exp }, { data: docs }] = await Promise.all([
      ctx.supabase.from("vehicles").select("plate, vin, brand, model, version, engine, fuel, power_hp, year, first_registration_date, purchase_date, mileage, status, owner_name").eq("organization_id", ctx.org.id).eq("id", id).maybeSingle(),
      ctx.supabase.from("maintenance_records").select("performed_at, kind, title, mileage, cost, garage_name, next_due_date, next_due_mileage").eq("vehicle_id", id).order("performed_at", { ascending: false }),
      ctx.supabase.from("expenses").select("spent_at, category, amount, currency, description").eq("vehicle_id", id).order("spent_at", { ascending: false }),
      ctx.supabase.from("vehicle_documents").select("title, type, issued_at, expires_at").eq("vehicle_id", id).order("created_at", { ascending: false }),
    ]);
    if (!v) return NextResponse.json({ error: t.errors.notFound }, { status: 404 });
    const vf = t.vehicles.fields;
    const mf = t.maintenance.fields;
    const ef = t.expenses.fields;
    title = fmt(x.vehicleReport, { plate: v.plate });
    const spec: Array<[string, Cell]> = [
      [vf.plate, v.plate], [vf.brand, v.brand], [vf.model, v.model], [vf.version, v.version], [vf.engine, v.engine],
      [vf.fuel, v.fuel ? t.vehicles.fuels[v.fuel as keyof typeof t.vehicles.fuels] : null], [vf.power, v.power_hp], [vf.year, v.year],
      [vf.firstRegistration, formatDate(v.first_registration_date, locale)], [vf.mileage, v.mileage], [vf.vin, v.vin],
      [vf.status, t.vehicles.statuses[v.status as keyof typeof t.vehicles.statuses]], [vf.owner, v.owner_name],
    ];
    tables = [
      // Unknown characteristics are left empty: never filled in by guesswork.
      { heading: x.characteristics, header: ["", ""], rows: spec.filter(([, val]) => val != null && val !== "") },
      {
        heading: x.maintenance,
        header: [mf.performedAt, mf.kind, mf.title, mf.mileage, `${mf.cost} (${cur})`, mf.garage, mf.nextDueDate, mf.nextDueMileage],
        numeric: [3, 4, 7],
        rows: (maint ?? []).map((m) => [formatDate(m.performed_at, locale), t.maintenanceKinds[m.kind as keyof typeof t.maintenanceKinds], m.title, m.mileage, m.cost == null ? null : Number(m.cost), m.garage_name, formatDate(m.next_due_date, locale), m.next_due_mileage]),
      },
      {
        heading: x.expenses,
        header: [ef.date, ef.category, ef.amount, ef.description],
        numeric: [2],
        rows: (exp ?? []).map((e) => [formatDate(e.spent_at, locale), t.expenseCategories[e.category as keyof typeof t.expenseCategories], Number(e.amount), e.description]),
        footer: [x.total, null, (exp ?? []).reduce((s, e) => s + Number(e.amount), 0), null],
      },
      {
        heading: x.documents,
        header: [t.documents.fields.title, t.documents.fields.type, t.documents.fields.issuedAt, t.documents.fields.expiresAt],
        rows: (docs ?? []).map((d) => [d.title, (t.documents.types as Record<string, string>)[d.type] ?? d.type, formatDate(d.issued_at, locale), formatDate(d.expires_at, locale)]),
      },
    ];
  } else {
    return NextResponse.json({ error: "unknown export" }, { status: 404 });
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const base = `autocare-${kind}-${stamp}`;
  const subtitle = fmt(x.generatedOn, { date: formatDate(new Date(), locale), org: ctx.org.name });
  try {
    let body: Buffer | string;
    let type: string;
    if (format === "xlsx") {
      body = await toXlsx(tables, { title, subtitle });
      type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    } else if (format === "pdf") {
      // Numbers are formatted for reading in the PDF; spreadsheets keep real numbers.
      const nf = new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-GB", { maximumFractionDigits: 2 });
      const readable = tables.map((tb) => ({ ...tb, rows: tb.rows.map((r) => r.map((c) => (typeof c === "number" ? nf.format(c) : c))), footer: tb.footer?.map((c) => (typeof c === "number" ? nf.format(c) : c)) }));
      body = await toPdf(readable, { title, subtitle, pageLabel: (n, total) => fmt(x.page, { n, total }) });
      type = "application/pdf";
    } else {
      const sep = locale === "fr" ? ";" : ",";
      const num = (c: Cell) => (typeof c === "number" && locale === "fr" ? String(c).replace(".", ",") : c);
      const tb = tables[0];
      body = toCsv([tb.header, ...tb.rows.map((r) => r.map(num))], sep);
      type = "text/csv; charset=utf-8";
    }
    await trackUsage(ctx, format === "xlsx" ? "export_xlsx" : format === "pdf" ? "export_pdf" : "export_csv");
    return new NextResponse(typeof body === "string" ? body : new Uint8Array(body), {
      headers: {
        "Content-Type": type,
        "Content-Disposition": `attachment; filename="${base}.${format}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    await logError("export", e, { userId: ctx.user.id, orgId: ctx.org.id, details: { kind, format } });
    return NextResponse.json({ error: t.errors.generic }, { status: 500 });
  }
}
