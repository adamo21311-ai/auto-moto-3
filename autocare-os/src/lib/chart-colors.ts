// Categorical slots validated for colorblind separation on the white surface (dataviz validator, light mode).
// Colour follows the category, never its rank: each expense category keeps the same colour everywhere.
export const EXPENSE_CATEGORIES = ["repair", "maintenance", "fuel", "tires", "insurance", "technical_inspection", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  repair: "#257de0",
  maintenance: "#f47230",
  fuel: "#00b894",
  tires: "#f2a600",
  insurance: "#ee7fac",
  technical_inspection: "#008a17",
  other: "#6a4ce2",
};

export const SINGLE_SERIES = "#1f5cff";
