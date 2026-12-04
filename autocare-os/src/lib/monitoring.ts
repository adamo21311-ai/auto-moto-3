import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Technical error log, read by platform administrators (/admin/errors).
 * Never throws: monitoring must not break the request it observes.
 * Messages are truncated and never contain request bodies (no personal data on purpose).
 */
export async function logError(source: string, error: unknown, extra: { path?: string | null; userId?: string | null; orgId?: string | null; digest?: string | null; details?: Record<string, unknown> } = {}) {
  const err = error instanceof Error ? error : new Error(String(error));
  console.error(`[${source}]`, err.message);
  try {
    const admin = createAdminClient();
    if (!admin) return;
    await admin.from("error_logs").insert({
      source: source.slice(0, 80),
      message: err.message.slice(0, 1000),
      digest: extra.digest ?? (err as Error & { digest?: string }).digest ?? null,
      path: extra.path?.slice(0, 300) ?? null,
      user_id: extra.userId ?? null,
      organization_id: extra.orgId ?? null,
      details: { ...(extra.details ?? {}), stack: err.stack?.split("\n").slice(0, 6).join("\n") },
    });
  } catch {
    // ignore
  }
}

export type UsageFeature =
  | "autoscan_read" | "autoscan_lookup" | "ai_invoice" | "ai_analysis" | "ai_report" | "ai_question"
  | "export_csv" | "export_xlsx" | "export_pdf" | "driver_report";

/** Records the use of a feature (usage statistics, AI consumption). Never throws. */
export async function trackUsage(ctx: { supabase: SupabaseClient; user: { id: string }; org: { id: string } }, feature: UsageFeature, units = 1) {
  try {
    await ctx.supabase.from("usage_events").insert({ organization_id: ctx.org.id, user_id: ctx.user.id, feature, units: Math.max(0, Math.round(units)) });
  } catch {
    // ignore
  }
}
