import { z } from "zod";
import type { Dictionary } from "@/i18n/dictionaries";
import { ACCOUNT_TYPES, FUEL_TYPES, INVITABLE_ROLES, VEHICLE_STATUSES } from "@/lib/types";

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v ?? null);
const optText = (max: number) => z.preprocess(blankToNull, z.string().trim().max(max).nullable());
const optInt = (min: number, max: number) => z.preprocess(blankToNull, z.coerce.number().int().min(min).max(max).nullable());
const optDate = z.preprocess(blankToNull, z.iso.date().nullable());

export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const passwordSchema = z.string().min(8).max(128);

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });

export const signupSchema = z.object({
  full_name: z.string().trim().min(1).max(120),
  email: emailSchema,
  password: passwordSchema,
  account_type: z.enum(ACCOUNT_TYPES as [string, ...string[]]),
  organization_name: z.string().trim().min(1).max(120),
});

export const organizationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  account_type: z.enum(ACCOUNT_TYPES as [string, ...string[]]),
});

export const organizationSettingsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  country: z.preprocess(blankToNull, z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).nullable()),
  locale: z.enum(["fr", "en"]),
});

export const profileSchema = z.object({
  full_name: z.string().trim().min(1).max(120),
  locale: z.enum(["fr", "en"]),
});

export const inviteSchema = z.object({
  email: emailSchema,
  role: z.enum(INVITABLE_ROLES as [string, ...string[]]),
});

const currentYear = new Date().getFullYear();

export const vehicleSchema = z.object({
  plate: z.string().trim().min(1).max(20).regex(/^[A-Za-z0-9][A-Za-z0-9 .-]*$/),
  vin: z.preprocess(blankToNull, z.string().trim().toUpperCase().regex(/^[A-HJ-NPR-Z0-9]{1,17}$/).nullable()),
  brand: optText(80),
  model: optText(80),
  version: optText(120),
  engine: optText(120),
  fuel: z.preprocess(blankToNull, z.enum(FUEL_TYPES as [string, ...string[]]).nullable()),
  power_hp: optInt(1, 3000),
  year: optInt(1886, currentYear + 1),
  first_registration_date: optDate,
  purchase_date: optDate,
  mileage: optInt(0, 5_000_000),
  status: z.enum(VEHICLE_STATUSES as [string, ...string[]]),
  owner_name: optText(120),
  driver_id: z.preprocess(blankToNull, z.string().uuid().nullable()),
  color: optText(40),
  notes: optText(2000),
});
export type VehicleInput = z.infer<typeof vehicleSchema>;

export function formToObject(formData: FormData): Record<string, FormDataEntryValue> {
  const out: Record<string, FormDataEntryValue> = {};
  for (const [k, v] of formData.entries()) if (!(k in out)) out[k] = v;
  return out;
}

/** Translates zod issues into one message per field. */
export function fieldErrors(error: z.ZodError, t: Dictionary): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_");
    if (out[key]) continue;
    const meta = issue as { origin?: string; minimum?: number | bigint };
    if ((issue.code === "invalid_type" && /received (undefined|null)/.test(issue.message)) || (issue.code === "too_small" && meta.origin === "string" && Number(meta.minimum) <= 1)) {
      out[key] = t.validation.required;
    } else if (issue.code === "too_small") {
      out[key] = t.validation.min;
    } else if (issue.code === "too_big") {
      out[key] = meta.origin === "string" ? t.validation.tooLong : t.validation.max;
    } else if (issue.code === "invalid_format" && (issue as { format?: string }).format === "email") {
      out[key] = t.validation.email;
    } else {
      out[key] = t.validation.invalid;
    }
  }
  return out;
}

export const MAINTENANCE_KINDS = ["oil_change", "filters", "tires", "brakes", "battery", "timing_belt", "fluids", "technical_inspection", "service", "repair", "other"] as const;
export const EXPENSE_CATEGORY_VALUES = ["repair", "maintenance", "fuel", "tires", "insurance", "technical_inspection", "other"] as const;
export const DOCUMENT_TYPE_VALUES = ["invoice", "insurance", "registration", "technical_inspection", "contract", "other"] as const;

const money = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/\s/g, "").replace(",", ".") : v),
  z.coerce.number().min(0).max(10_000_000).multipleOf(0.01),
);
const optMoney = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.replace(/\s/g, "").replace(",", ".") : v), z.coerce.number().min(0).max(10_000_000).nullable());
const uuid = z.string().uuid();
const optUuid = z.preprocess(blankToNull, z.string().uuid().nullable());

export const maintenanceSchema = z.object({
  vehicle_id: uuid,
  kind: z.enum(MAINTENANCE_KINDS),
  title: optText(120),
  description: optText(2000),
  performed_at: z.iso.date(),
  mileage: optInt(0, 5_000_000),
  cost: optMoney,
  garage_name: optText(120),
  next_due_date: optDate,
  next_due_mileage: optInt(0, 5_000_000),
});
export type MaintenanceInput = z.infer<typeof maintenanceSchema>;

export const expenseSchema = z.object({
  vehicle_id: optUuid,
  category: z.enum(EXPENSE_CATEGORY_VALUES),
  amount: money,
  spent_at: z.iso.date(),
  description: optText(500),
});

export const documentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  type: z.enum(DOCUMENT_TYPE_VALUES),
  vehicle_id: optUuid,
  issued_at: optDate,
  expires_at: optDate,
});

export const driverSchema = z.object({
  full_name: z.string().trim().min(1).max(120),
  email: z.preprocess(blankToNull, z.string().trim().toLowerCase().email().max(254).nullable()),
  phone: optText(40),
  license_number: optText(40),
  license_expires_at: optDate,
  notes: optText(1000),
});

export const driverReportSchema = z.object({
  kind: z.enum(["problem", "mileage", "incident"]),
  description: optText(4000),
  mileage: optInt(0, 5_000_000),
  reporter_name: optText(120),
  reporter_contact: optText(200),
});
