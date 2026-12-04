"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { storeDocument } from "@/lib/documents";
import { dbErrorMessage } from "@/lib/errors";
import { hasFeature } from "@/lib/features";
import { readFile } from "@/lib/files";
import { logError, trackUsage } from "@/lib/monitoring";
import { aiProvider, askFleet, extractInvoice, writeReport } from "@/lib/providers/ai";
import { createAdminClient } from "@/lib/supabase/admin";
import { can, type ActionState } from "@/lib/types";

/** Stores the invoice, asks the AI to read it, and keeps the extraction on the document for review. */
export async function analyzeInvoice(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  if (!hasFeature(ctx.subscription, "ai_invoices")) return { error: t.moduleErrors.featureNotInPlan };
  if (!aiProvider()) return { error: t.moduleErrors.aiNotConfigured };
  const file = readFile(formData, "invoice");
  if (!file) return { error: t.documents.fileRequired };

  const stored = await storeDocument(ctx, file, { title: `${t.documents.types.invoice} — ${file.name || new Date().toISOString().slice(0, 10)}`.slice(0, 200), type: "invoice", vehicle_id: null });
  if ("error" in stored) return { error: stored.error === "db" ? dbErrorMessage(stored.dbError, t) : t.errors[stored.error] };

  try {
    const result = await extractInvoice(stored.doc.buffer, stored.doc.mime);
    await trackUsage(ctx, "ai_invoice", result.tokens ?? 0);
    await ctx.supabase.from("vehicle_documents")
      .update({ extracted_data: { ...result.data, demo: result.demo }, extraction_provider: result.provider, extracted_at: new Date().toISOString() })
      .eq("id", stored.doc.id);
  } catch (e) {
    await logError("ai:invoice", e, { userId: ctx.user.id, orgId: ctx.org.id });
    redirect(`/assistant?doc=${stored.doc.id}&failed=1`);
  }
  redirect(`/assistant?doc=${stored.doc.id}`);
}

/** Builds the facts in SQL, lets the AI write around them, and stores both. */
export async function generateReport(): Promise<ActionState> {
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  if (!hasFeature(ctx.subscription, "ai_expense_analysis")) return { error: t.moduleErrors.featureNotInPlan };
  if (!aiProvider()) return { error: t.moduleErrors.aiNotConfigured };
  const { data: facts, error } = await ctx.supabase.rpc("expense_insights", { p_org: ctx.org.id });
  if (error) return { error: dbErrorMessage(error, t) };
  const { data: summary } = await ctx.supabase.rpc("dashboard_summary", { p_org: ctx.org.id });
  const allFacts = { currency: ctx.org.currency, fleet: summary, insights: facts };
  try {
    const report = await writeReport(allFacts, locale, ctx.org.currency);
    await trackUsage(ctx, "ai_report", report.tokens ?? 0);
    const end = new Date();
    const start = new Date(end.getFullYear(), end.getMonth() - 11, 1);
    const ins = await ctx.supabase.from("ai_reports").insert({
      organization_id: ctx.org.id, kind: "expense_analysis", facts: allFacts, content: report.content, provider: report.provider,
      period_start: start.toISOString().slice(0, 10), period_end: end.toISOString().slice(0, 10), created_by: ctx.user.id,
    });
    if (ins.error) return { error: dbErrorMessage(ins.error, t) };
  } catch (e) {
    await logError("ai:report", e, { userId: ctx.user.id, orgId: ctx.org.id });
    return { error: t.moduleErrors.aiFailed };
  }
  revalidatePath("/assistant");
  return { ok: true };
}

export async function deleteReport(id: string): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  await ctx.supabase.from("ai_reports").delete().eq("id", id).eq("organization_id", ctx.org.id);
  revalidatePath("/assistant");
  return { ok: true };
}

/** Monthly report: facts for the current and previous month computed here, AI writes around them. */
export async function generateMonthlyReport(): Promise<ActionState> {
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  if (!hasFeature(ctx.subscription, "ai_expense_analysis")) return { error: t.moduleErrors.featureNotInPlan };
  if (!aiProvider()) return { error: t.moduleErrors.aiNotConfigured };
  const now = new Date();
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const startIso = `${ym(start)}-01`;
  const [{ data: exp }, { data: maint }, { data: alerts }, { data: summary }] = await Promise.all([
    ctx.supabase.from("expenses").select("spent_at, category, amount, vehicle:vehicles(plate)").eq("organization_id", ctx.org.id).gte("spent_at", startIso),
    ctx.supabase.from("maintenance_records").select("performed_at, kind, cost, vehicle:vehicles(plate)").eq("organization_id", ctx.org.id).gte("performed_at", startIso),
    ctx.supabase.rpc("dashboard_alerts", { p_org: ctx.org.id, p_horizon_days: 45 }),
    ctx.supabase.rpc("dashboard_summary", { p_org: ctx.org.id }),
  ]);
  const months = [ym(start), ym(now)];
  const byMonth = Object.fromEntries(months.map((m) => [m, { total: 0, by_category: {} as Record<string, number>, by_vehicle: {} as Record<string, number> }]));
  for (const e of (exp ?? []) as unknown as Array<{ spent_at: string; category: string; amount: number; vehicle: { plate: string } | null }>) {
    const b = byMonth[e.spent_at.slice(0, 7)];
    if (!b) continue;
    b.total += Number(e.amount);
    b.by_category[e.category] = (b.by_category[e.category] ?? 0) + Number(e.amount);
    const plate = e.vehicle?.plate ?? "-";
    b.by_vehicle[plate] = (b.by_vehicle[plate] ?? 0) + Number(e.amount);
  }
  const facts = {
    currency: ctx.org.currency,
    current_month: months[1], previous_month: months[0],
    current_month_is_partial: true,
    spending: byMonth,
    maintenance_done: (maint ?? []).length,
    upcoming_due: (alerts ?? []).slice(0, 20),
    fleet: summary,
  };
  try {
    const report = await writeReport(facts, locale, ctx.org.currency);
    await trackUsage(ctx, "ai_report", report.tokens ?? 0);
    const ins = await ctx.supabase.from("ai_reports").insert({
      organization_id: ctx.org.id, kind: "fleet_report", facts, content: report.content, provider: report.provider,
      period_start: startIso, period_end: now.toISOString().slice(0, 10), created_by: ctx.user.id,
    });
    if (ins.error) return { error: dbErrorMessage(ins.error, t) };
  } catch (e) {
    await logError("ai:monthly", e, { userId: ctx.user.id, orgId: ctx.org.id });
    return { error: t.moduleErrors.aiFailed };
  }
  revalidatePath("/assistant");
  return { ok: true };
}

const QUESTION_DAILY_LIMIT = 100;

/** Question about the fleet, answered only from the data this user can read (RLS-scoped queries). */
export async function askFleetQuestion(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  if (ctx.role === "driver") return { error: t.errors.forbidden };
  if (!hasFeature(ctx.subscription, "ai_invoices")) return { error: t.moduleErrors.featureNotInPlan };
  if (!aiProvider()) return { error: t.moduleErrors.aiNotConfigured };
  const question = String(formData.get("question") ?? "").trim().slice(0, 500);
  if (question.length < 5) return { error: t.xAsk.tooShort, data: { question } };

  // Daily cap per organization (usage log is only readable with the service role).
  const admin = createAdminClient();
  if (admin) {
    const since = new Date(Date.now() - 86400000).toISOString();
    const { count } = await admin.from("usage_events").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id).eq("feature", "ai_question").gte("created_at", since);
    if ((count ?? 0) >= QUESTION_DAILY_LIMIT) return { error: t.errors.rateLimited, data: { question } };
  }

  const since = new Date(new Date().getFullYear() - 1, 0, 1).toISOString().slice(0, 10);
  const [{ data: vehicles }, { data: expenses }, { data: maint }, { data: alerts }, { data: docs }] = await Promise.all([
    ctx.supabase.from("vehicles").select("id, plate, brand, model, year, fuel, mileage, status, driver:drivers(full_name)").eq("organization_id", ctx.org.id).is("archived_at", null).limit(200),
    ctx.supabase.from("expenses").select("vehicle_id, category, amount, spent_at").eq("organization_id", ctx.org.id).gte("spent_at", since).limit(5000),
    ctx.supabase.from("maintenance_records").select("vehicle_id, performed_at, kind, title, mileage, cost, next_due_date, next_due_mileage").eq("organization_id", ctx.org.id).order("performed_at", { ascending: false }).limit(300),
    ctx.supabase.rpc("dashboard_alerts", { p_org: ctx.org.id, p_horizon_days: 60 }),
    ctx.supabase.from("vehicle_documents").select("vehicle_id, type, title, expires_at").eq("organization_id", ctx.org.id).not("expires_at", "is", null).limit(200),
  ]);
  const plate = new Map((vehicles ?? []).map((v) => [v.id, v.plate]));
  // Expenses are aggregated per vehicle, month and category to keep the request small.
  const agg = new Map<string, number>();
  for (const e of expenses ?? []) {
    const key = `${plate.get(e.vehicle_id ?? "") ?? "none"}|${e.spent_at.slice(0, 7)}|${e.category}`;
    agg.set(key, (agg.get(key) ?? 0) + Number(e.amount));
  }
  const facts = {
    today: new Date().toISOString().slice(0, 10),
    currency: ctx.org.currency,
    vehicles: (vehicles ?? []).map(({ driver, ...v }) => ({ ...v, id: undefined, driver: (driver as unknown as { full_name: string } | null)?.full_name ?? null })),
    expenses_by_vehicle_month_category: [...agg.entries()].map(([k, total]) => { const [p, month, category] = k.split("|"); return { plate: p, month, category, total: Math.round(total * 100) / 100 }; }),
    maintenance: (maint ?? []).map(({ vehicle_id, ...m }) => ({ plate: plate.get(vehicle_id), ...m })),
    due_soon: alerts ?? [],
    documents_with_expiry: (docs ?? []).map(({ vehicle_id, ...d }) => ({ plate: vehicle_id ? plate.get(vehicle_id) : null, ...d })),
  };
  try {
    const res = await askFleet(question, facts, locale, ctx.org.currency);
    await trackUsage(ctx, "ai_question", res.tokens ?? 0);
    return {
      ok: true,
      data: {
        question,
        answer: res.answer.answer,
        missing: res.answer.data_missing ? "1" : "",
        demo: res.demo ? "1" : "",
        basis: JSON.stringify({ vehicles: facts.vehicles.length, expenses: (expenses ?? []).length, maintenance: facts.maintenance.length }),
      },
    };
  } catch (e) {
    await logError("ai:question", e, { userId: ctx.user.id, orgId: ctx.org.id });
    return { error: t.moduleErrors.aiFailed, data: { question } };
  }
}
