"use server";

import { getI18n } from "@/i18n/server";
import { dbErrorMessage } from "@/lib/errors";
import { checkFile, DOCUMENT_BUCKET, IMAGE_TYPES } from "@/lib/files";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/types";
import { driverReportSchema, fieldErrors, formToObject } from "@/lib/validation";

/** Public driver report. Everything is validated again by the submit_vehicle_report() RPC (token, limits, rate). */
export async function submitDriverReport(token: string, _: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const supabase = await createClient();
  const raw = formToObject(formData);
  const keep = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const parsed = driverReportSchema.safeParse(raw);
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t), data: keep };
  if (parsed.data.kind === "mileage" && parsed.data.mileage == null) return { error: t.moduleErrors.mileageRequired, fieldErrors: { mileage: t.moduleErrors.mileageRequired }, data: keep };

  const { data: info } = await supabase.rpc("qr_public_info", { p_token: token });
  const qr = (info as Array<{ organization_id: string; active: boolean }> | null)?.[0];
  if (!qr?.active) return { error: t.driverForm.invalid };

  const photos = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 6);
  const paths: string[] = [];
  for (const photo of photos) {
    const checked = await checkFile(photo, IMAGE_TYPES, 8 * 1024 * 1024);
    if ("error" in checked) return { error: t.errors[checked.error], fieldErrors: { photos: t.errors[checked.error] }, data: keep };
    const path = `${qr.organization_id}/reports/${token}/${crypto.randomUUID()}.${checked.ext}`;
    const up = await supabase.storage.from(DOCUMENT_BUCKET).upload(path, checked.buffer, { contentType: checked.mime });
    if (up.error) {
      console.error("[qr] upload", up.error.message);
      return { error: t.errors.generic, data: keep };
    }
    paths.push(path);
  }

  const { error } = await supabase.rpc("submit_vehicle_report", {
    p_token: token,
    p_kind: parsed.data.kind,
    p_description: parsed.data.description,
    p_mileage: parsed.data.mileage,
    p_reporter_name: parsed.data.reporter_name,
    p_reporter_contact: parsed.data.reporter_contact,
    p_photo_paths: paths,
  });
  if (error) return { error: dbErrorMessage(error, t), data: keep };
  return { ok: true, message: t.driverForm.sent };
}
