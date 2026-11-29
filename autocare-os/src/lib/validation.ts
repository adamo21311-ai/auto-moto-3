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
