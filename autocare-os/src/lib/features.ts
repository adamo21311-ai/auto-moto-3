import { FALLBACK_PLANS } from "./plans";
import type { Subscription } from "./types";
import { subscriptionActiveAt } from "./subscription";

export type Feature =
  | "vehicles" | "maintenance" | "alerts" | "documents" | "autoscan" | "ai_invoices" | "qr_codes"
  | "drivers" | "statistics" | "multi_managers" | "advanced_reports" | "ai_expense_analysis" | "exports";

/** Mirrors public.org_has_feature(): the database stays the authority, this only drives the UI. */
export function hasFeature(sub: Subscription | null, feature: Feature): boolean {
  return !!sub && subscriptionActiveAt(sub, new Date()) && (sub.plan?.features ?? []).includes(feature);
}

export function minPlanFor(feature: Feature): string {
  return FALLBACK_PLANS.find((p) => p.features.includes(feature))?.name ?? "Business";
}
