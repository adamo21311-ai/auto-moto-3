"use server";

import { revalidatePath } from "next/cache";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { dbErrorMessage } from "@/lib/errors";
import { newQrToken } from "@/lib/qr";
import { can, type ActionState } from "@/lib/types";

/** Creates the vehicle's QR code, or replaces its token (the old printed code stops working). */
export async function generateQr(vehicleId: string): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const { data: existing } = await ctx.supabase.from("qr_codes").select("id").eq("vehicle_id", vehicleId).eq("organization_id", ctx.org.id).maybeSingle();
  const res = existing
    ? await ctx.supabase.from("qr_codes").update({ token: newQrToken(), active: true }).eq("id", existing.id)
    : await ctx.supabase.from("qr_codes").insert({ organization_id: ctx.org.id, vehicle_id: vehicleId, token: newQrToken() });
  if (res.error) return { error: dbErrorMessage(res.error, t) };
  revalidatePath(`/vehicles/${vehicleId}`);
  return { ok: true };
}

export async function setQrActive(vehicleId: string, active: boolean): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const { error } = await ctx.supabase.from("qr_codes").update({ active }).eq("vehicle_id", vehicleId).eq("organization_id", ctx.org.id);
  if (error) return { error: dbErrorMessage(error, t) };
  revalidatePath(`/vehicles/${vehicleId}`);
  return { ok: true };
}

export async function setReportStatus(reportId: string, status: "acknowledged" | "resolved"): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const { data, error } = await ctx.supabase.from("vehicle_reports").update({ status }).eq("id", reportId).eq("organization_id", ctx.org.id).select("vehicle_id").maybeSingle();
  if (error) return { error: dbErrorMessage(error, t) };
  if (data) revalidatePath(`/vehicles/${data.vehicle_id}`);
  return { ok: true };
}
