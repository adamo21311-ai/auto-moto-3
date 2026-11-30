import type { Dictionary } from "@/i18n/dictionaries";

interface DbLikeError {
  code?: string;
  message?: string;
}

const DB_CODES: Array<[string, keyof Dictionary["errors"]]> = [
  ["VEHICLE_QUOTA_EXCEEDED", "vehicleQuota"],
  ["MEMBER_QUOTA_EXCEEDED", "memberQuota"],
  ["MANAGER_QUOTA_EXCEEDED", "managerQuota"],
  ["SUBSCRIPTION_INACTIVE", "subscriptionInactive"],
  ["LAST_OWNER", "lastOwner"],
  ["INVITATION_EMAIL_MISMATCH", "invitationMismatch"],
  ["INVITATION_EXPIRED", "invitationExpired"],
  ["INVITATION_ALREADY_USED", "invitationUsed"],
  ["INVITATION_NOT_FOUND", "invitationNotFound"],
];

const MODULE_CODES: Array<[string, keyof Dictionary["moduleErrors"]]> = [
  ["FEATURE_NOT_IN_PLAN", "featureNotInPlan"],
  ["QR_INVALID", "qrInvalid"],
  ["MILEAGE_REQUIRED", "mileageRequired"],
  ["MILEAGE_INVALID", "mileageInvalid"],
];

/** Turns a Supabase / Postgres error into a translated, user-safe message. Details are logged server-side only. */
export function dbErrorMessage(error: DbLikeError | null | undefined, t: Dictionary, context?: "vehicle"): string {
  if (!error) return t.errors.generic;
  const msg = error.message ?? "";
  for (const [needle, key] of DB_CODES) if (msg.includes(needle)) return t.errors[key];
  for (const [needle, key] of MODULE_CODES) if (msg.includes(needle)) return t.moduleErrors[key];
  if (msg.includes("RATE_LIMITED")) return t.errors.rateLimited;
  if (error.code === "23505") return context === "vehicle" ? t.errors.duplicatePlate : t.errors.invalidForm;
  if (error.code === "42501" || msg.includes("row-level security")) return t.errors.forbidden;
  if (error.code === "PGRST116") return t.errors.notFound;
  console.error("[db]", error.code, msg);
  return t.errors.generic;
}

export function authErrorMessage(error: { code?: string; message?: string; status?: number }, t: Dictionary): string {
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  if (code === "invalid_credentials" || msg.includes("invalid login")) return t.errors.invalidCredentials;
  if (code === "email_not_confirmed" || msg.includes("not confirmed")) return t.errors.emailNotConfirmed;
  if (code === "user_already_exists" || msg.includes("already registered")) return t.errors.userExists;
  if (code === "weak_password" || msg.includes("password should")) return t.errors.weakPassword;
  if (error.status === 429 || code.includes("rate_limit")) return t.errors.rateLimited;
  console.error("[auth]", code, error.message);
  return t.errors.generic;
}
