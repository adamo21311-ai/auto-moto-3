"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { storeDocument } from "@/lib/documents";
import { dbErrorMessage } from "@/lib/errors";
import { hasFeature } from "@/lib/features";
import { readFile } from "@/lib/files";
import { aiProvider, extractInvoice, writeReport } from "@/lib/providers/ai";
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
    await ctx.supabase.from("vehicle_documents")
      .update({ extracted_data: { ...result.data, demo: result.demo }, extraction_provider: result.provider, extracted_at: new Date().toISOString() })
      .eq("id", stored.doc.id);
  } catch (e) {
    console.error("[ai] invoice", (e as Error).message);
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
    const end = new Date();
    const start = new Date(end.getFullYear(), end.getMonth() - 11, 1);
    const ins = await ctx.supabase.from("ai_reports").insert({
      organization_id: ctx.org.id, kind: "expense_analysis", facts: allFacts, content: report.content, provider: report.provider,
      period_start: start.toISOString().slice(0, 10), period_end: end.toISOString().slice(0, 10), created_by: ctx.user.id,
    });
    if (ins.error) return { error: dbErrorMessage(ins.error, t) };
  } catch (e) {
    console.error("[ai] report", (e as Error).message);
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
