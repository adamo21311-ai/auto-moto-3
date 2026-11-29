import type { Plan } from "./types";

// Mirror of the `plans` seed in supabase/migrations (the database stays the source of truth for quotas).
// Used only to render the public pricing when the database is not reachable.
export const TRIAL_DAYS = 14;
export const FALLBACK_PLANS: Plan[] = [
  { id: "starter", name: "Starter", price_cents: 1900, currency: "EUR", vehicle_limit: 5, member_limit: 3, manager_limit: 1, sort_order: 1, features: ["vehicles", "maintenance", "alerts", "documents"] },
  { id: "pro", name: "Pro", price_cents: 3900, currency: "EUR", vehicle_limit: 20, member_limit: 10, manager_limit: 2, sort_order: 2, features: ["vehicles", "maintenance", "alerts", "documents", "autoscan", "ai_invoices", "qr_codes", "drivers", "statistics"] },
  { id: "business", name: "Business", price_cents: 7900, currency: "EUR", vehicle_limit: 60, member_limit: 50, manager_limit: 20, sort_order: 3, features: ["vehicles", "maintenance", "alerts", "documents", "autoscan", "ai_invoices", "qr_codes", "drivers", "statistics", "multi_managers", "advanced_reports", "ai_expense_analysis", "exports"] },
];
