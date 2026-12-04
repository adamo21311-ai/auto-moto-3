export type AccountType = "individual" | "garage" | "fleet";
export type MemberRole = "owner" | "admin" | "manager" | "viewer" | "driver";
export type VehicleStatus = "active" | "immobilized" | "in_service" | "sold" | "archived";
export type FuelType = "petrol" | "diesel" | "hybrid" | "plugin_hybrid" | "electric" | "lpg" | "cng" | "hydrogen" | "other";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled" | "incomplete" | "unpaid";

export const ACCOUNT_TYPES: AccountType[] = ["individual", "garage", "fleet"];
export const MEMBER_ROLES: MemberRole[] = ["owner", "admin", "manager", "viewer", "driver"];
export const INVITABLE_ROLES: MemberRole[] = ["admin", "manager", "viewer"];
export const VEHICLE_STATUSES: VehicleStatus[] = ["active", "immobilized", "in_service", "sold"];
export const FUEL_TYPES: FuelType[] = ["petrol", "diesel", "hybrid", "plugin_hybrid", "electric", "lpg", "cng", "hydrogen", "other"];

export interface Organization {
  id: string;
  name: string;
  account_type: AccountType;
  country: string | null;
  currency: string;
  locale: string;
  disabled_at?: string | null;
  disabled_reason?: string | null;
}

export interface Plan {
  id: "starter" | "pro" | "business";
  name: string;
  price_cents: number;
  currency: string;
  vehicle_limit: number;
  member_limit: number;
  manager_limit: number;
  features: string[];
  sort_order: number;
  price_yearly_cents?: number | null;
}

export interface Subscription {
  organization_id: string;
  plan_id: Plan["id"];
  status: SubscriptionStatus;
  trial_ends_at: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  billing_interval?: "month" | "year";
  payment_failed_at?: string | null;
  plan: Plan;
}

export interface Vehicle {
  id: string;
  organization_id: string;
  plate: string;
  vin: string | null;
  brand: string | null;
  model: string | null;
  version: string | null;
  engine: string | null;
  fuel: FuelType | null;
  power_hp: number | null;
  year: number | null;
  first_registration_date: string | null;
  purchase_date: string | null;
  mileage: number | null;
  mileage_updated_at: string | null;
  status: VehicleStatus;
  owner_name: string | null;
  driver_id: string | null;
  photo_path: string | null;
  color: string | null;
  notes: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DashboardSummary {
  vehicles_total: number;
  vehicles_active: number;
  vehicles_immobilized: number;
  maintenance_upcoming: number;
  inspections_upcoming: number;
  documents_expiring: number;
  expenses_month: number;
  maintenance_cost_total: number;
}

export interface DashboardAlert {
  kind: "maintenance" | "inspection" | "document" | "immobilized";
  severity: "urgent" | "warning";
  vehicle_id: string | null;
  plate: string | null;
  label: string;
  due_date: string | null;
  due_mileage: number | null;
  current_mileage: number | null;
}

/** Shape returned by every server action used with useActionState. */
export interface ActionState {
  ok?: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
  data?: Record<string, string>;
}

export const can = {
  writeFleet: (role: MemberRole) => role === "owner" || role === "admin" || role === "manager",
  admin: (role: MemberRole) => role === "owner" || role === "admin",
  owner: (role: MemberRole) => role === "owner",
};
