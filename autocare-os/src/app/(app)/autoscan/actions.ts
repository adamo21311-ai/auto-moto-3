"use server";

import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { dbErrorMessage } from "@/lib/errors";
import { hasFeature } from "@/lib/features";
import { logError, trackUsage } from "@/lib/monitoring";
import { checkFile, DOCUMENT_BUCKET, IMAGE_TYPES, readFile, SCAN_MAX_BYTES } from "@/lib/files";
import { formatPlate, getPlateRecognizer, normalizePlate, type PlateCandidate } from "@/lib/providers/plate";
import { lookupVehicle, vehicleLookupProvider, type VehicleLookupData } from "@/lib/providers/vehicle-lookup";
import { can } from "@/lib/types";

export interface ScanResult {
  error?: string;
  scanId?: string;
  candidates?: PlateCandidate[];
  provider?: string | null;
  demo?: boolean;
  recognitionFailed?: boolean;
}

/** Step 1: store the photo, read the plate with the configured provider, log the scan. */
export async function scanPlate(formData: FormData): Promise<ScanResult> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  if (!hasFeature(ctx.subscription, "autoscan")) return { error: t.moduleErrors.featureNotInPlan };

  const file = readFile(formData, "image");
  let imagePath: string | null = null;
  let candidates: PlateCandidate[] = [];
  let providerId: string | null = null;
  let demo = false;
  let recognitionFailed = false;

  if (file) {
    const checked = await checkFile(file, IMAGE_TYPES, SCAN_MAX_BYTES);
    if ("error" in checked) return { error: t.errors[checked.error] };
    imagePath = `${ctx.org.id}/scans/${crypto.randomUUID()}.${checked.ext}`;
    const up = await ctx.supabase.storage.from(DOCUMENT_BUCKET).upload(imagePath, checked.buffer, { contentType: checked.mime });
    if (up.error) {
      await logError("autoscan:upload", up.error, { userId: ctx.user.id, orgId: ctx.org.id });
      imagePath = null;
    }
    const recognizer = getPlateRecognizer();
    if (recognizer) {
      providerId = recognizer.id;
      try {
        const r = await recognizer.recognize(checked.buffer, checked.mime, ctx.org.country);
        candidates = r.candidates;
        demo = r.demo;
        await trackUsage(ctx, "autoscan_read");
      } catch (e) {
        await logError("autoscan:recognize", e, { userId: ctx.user.id, orgId: ctx.org.id, details: { provider: recognizer.id } });
        recognitionFailed = true;
      }
    }
  }

  const { data, error } = await ctx.supabase
    .from("scan_history")
    .insert({
      organization_id: ctx.org.id,
      user_id: ctx.user.id,
      image_path: imagePath,
      ocr_provider: providerId ?? "manual",
      raw_text: candidates.length ? JSON.stringify(candidates) : null,
      plate_detected: candidates[0]?.plate ?? null,
      confidence: candidates[0]?.confidence ?? null,
    })
    .select("id")
    .single();
  if (error || !data) return { error: dbErrorMessage(error, t) };
  return { scanId: data.id, candidates, provider: providerId, demo, recognitionFailed };
}

export interface LookupResult {
  error?: string;
  plate?: string;
  existing?: { id: string; plate: string; label: string } | null;
  status?: "found" | "not_found" | "not_configured" | "error";
  provider?: string;
  demo?: boolean;
  data?: VehicleLookupData | null;
}

/** Step 2: the user confirms the plate; check the fleet, then query the authorized data source. */
export async function lookupPlate(scanId: string, rawPlate: string): Promise<LookupResult> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const key = normalizePlate(rawPlate);
  if (key.length < 2 || key.length > 15) return { error: t.validation.invalid };
  const plate = formatPlate(rawPlate);

  const { data: existing } = await ctx.supabase
    .from("vehicles").select("id, plate, brand, model").eq("organization_id", ctx.org.id).eq("plate_normalized", key).maybeSingle();

  let status: LookupResult["status"] = "not_configured";
  let provider: string | undefined;
  let demo = false;
  let data: VehicleLookupData | null = null;
  if (!existing && vehicleLookupProvider()) {
    try {
      const r = await lookupVehicle(plate, ctx.org.country);
      if (r) {
        provider = r.provider;
        demo = r.demo;
        data = r.data;
        status = r.data ? "found" : "not_found";
        await trackUsage(ctx, "autoscan_lookup");
      }
    } catch (e) {
      await logError("autoscan:lookup", e, { userId: ctx.user.id, orgId: ctx.org.id });
      status = "error";
    }
  }

  await ctx.supabase
    .from("scan_history")
    .update({ plate_confirmed: plate, lookup_provider: provider ?? null, lookup_status: existing ? "existing" : status, lookup_data: data, vehicle_id: existing?.id ?? null })
    .eq("id", scanId)
    .eq("organization_id", ctx.org.id);

  return {
    plate,
    existing: existing ? { id: existing.id, plate: existing.plate, label: [existing.brand, existing.model].filter(Boolean).join(" ") } : null,
    status: existing ? undefined : status,
    provider,
    demo,
    data,
  };
}
