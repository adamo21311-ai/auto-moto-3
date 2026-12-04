"use server";

import { revalidatePath } from "next/cache";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { dbErrorMessage } from "@/lib/errors";
import { checkFile, DOCUMENT_BUCKET, IMAGE_TYPES } from "@/lib/files";
import { logError, trackUsage } from "@/lib/monitoring";
import type { ActionState } from "@/lib/types";
import { driverReportSchema, fieldErrors, formToObject } from "@/lib/validation";

/**
 * Report filed by a signed-in driver. The database checks again that the vehicle is assigned to them
 * (submit_driver_report and the storage policy), so a forged vehicle id is refused.
 */
export async function submitAppDriverReport(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  const raw = formToObject(formData);
  const keep = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const vehicleId = String(raw.vehicle_id ?? "");
  if (ctx.role !== "driver" || !/^[0-9a-f-]{36}$/.test(vehicleId)) return { error: t.errors.forbidden, data: keep };
  const parsed = driverReportSchema.safeParse(raw);
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t), data: keep };
  if (parsed.data.kind === "mileage" && parsed.data.mileage == null) return { error: t.moduleErrors.mileageRequired, fieldErrors: { mileage: t.moduleErrors.mileageRequired }, data: keep };
  if (parsed.data.kind !== "mileage" && !parsed.data.description) return { error: t.xDriverSpace.descriptionRequired, fieldErrors: { description: t.xDriverSpace.descriptionRequired }, data: keep };

  const photos = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 6);
  const paths: string[] = [];
  for (const photo of photos) {
    const checked = await checkFile(photo, IMAGE_TYPES, 8 * 1024 * 1024);
    if ("error" in checked) return { error: t.errors[checked.error], fieldErrors: { photos: t.errors[checked.error] }, data: keep };
    const path = `${ctx.org.id}/reports/driver/${vehicleId}/${crypto.randomUUID()}.${checked.ext}`;
    const up = await ctx.supabase.storage.from(DOCUMENT_BUCKET).upload(path, checked.buffer, { contentType: checked.mime });
    if (up.error) {
      await logError("driver:upload", up.error, { userId: ctx.user.id, orgId: ctx.org.id });
      return { error: t.errors.forbidden, data: keep };
    }
    paths.push(path);
  }

  const { error } = await ctx.supabase.rpc("submit_driver_report", {
    p_vehicle: vehicleId,
    p_kind: parsed.data.kind,
    p_description: parsed.data.description,
    p_mileage: parsed.data.mileage,
    p_photo_paths: paths,
  });
  if (error) {
    if (paths.length) await ctx.supabase.storage.from(DOCUMENT_BUCKET).remove(paths);
    if (error.message.includes("NOT_ALLOWED")) return { error: t.errors.forbidden, data: keep };
    if (error.message.includes("DESCRIPTION_REQUIRED")) return { error: t.xDriverSpace.descriptionRequired, data: keep };
    return { error: dbErrorMessage(error, t), data: keep };
  }
  await trackUsage(ctx, "driver_report");
  revalidatePath("/driver");
  return { ok: true, message: t.xDriverSpace.sent };
}
