"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { dbErrorMessage } from "@/lib/errors";
import { checkFile, IMAGE_TYPES } from "@/lib/files";
import { PHOTO_BUCKET, PHOTO_MAX_BYTES } from "@/lib/storage";
import { can, type ActionState } from "@/lib/types";
import { fieldErrors, formToObject, vehicleSchema } from "@/lib/validation";

function readPhoto(formData: FormData): File | null {
  const f = formData.get("photo");
  return f instanceof File && f.size > 0 ? f : null;
}

function keepValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") out[k] = v;
  return out;
}

type CheckedPhoto = { buffer: Buffer; ext: string; mime: string };

async function preparePhoto(formData: FormData): Promise<{ photo: CheckedPhoto | null; error?: "fileTooLarge" | "fileType" }> {
  const file = readPhoto(formData);
  if (!file) return { photo: null };
  const checked = await checkFile(file, IMAGE_TYPES, PHOTO_MAX_BYTES);
  if ("error" in checked) return { photo: null, error: checked.error };
  return { photo: checked };
}

async function uploadPhoto(ctx: Awaited<ReturnType<typeof getAppContext>>, vehicleId: string, file: CheckedPhoto) {
  const path = `${ctx.org.id}/${vehicleId}/${crypto.randomUUID()}.${file.ext}`;
  const { error } = await ctx.supabase.storage.from(PHOTO_BUCKET).upload(path, file.buffer, { contentType: file.mime, upsert: false });
  if (error) {
    console.error("[storage] upload", error.message);
    return null;
  }
  return path;
}

export async function createVehicle(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };

  const parsed = vehicleSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t), data: keepValues(formData) };
  const { photo, error: photoError } = await preparePhoto(formData);
  if (photoError) return { error: t.errors[photoError], fieldErrors: { photo: t.errors[photoError] }, data: keepValues(formData) };

  const values = parsed.data;
  const { data: created, error } = await ctx.supabase
    .from("vehicles")
    .insert({
      ...values,
      driver_id: formData.has("driver_id") ? values.driver_id : null,
      plate: values.plate.toUpperCase(),
      organization_id: ctx.org.id,
      created_by: ctx.user.id,
      mileage_updated_at: values.mileage != null ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  if (error || !created) return { error: dbErrorMessage(error, t, "vehicle"), data: keepValues(formData) };

  if (photo) {
    const path = await uploadPhoto(ctx, created.id, photo);
    if (path) await ctx.supabase.from("vehicles").update({ photo_path: path }).eq("id", created.id);
  }
  const scanId = formData.get("scan_id");
  if (typeof scanId === "string" && scanId) {
    await ctx.supabase.from("scan_history").update({ vehicle_id: created.id }).eq("id", scanId).eq("organization_id", ctx.org.id);
  }
  revalidatePath("/vehicles");
  redirect(`/vehicles/${created.id}?saved=created`);
}

export async function updateVehicle(id: string, _: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };

  const parsed = vehicleSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t), data: keepValues(formData) };
  const { photo, error: photoError } = await preparePhoto(formData);
  if (photoError) return { error: t.errors[photoError], fieldErrors: { photo: t.errors[photoError] }, data: keepValues(formData) };

  const { data: current, error: readError } = await ctx.supabase
    .from("vehicles").select("id, mileage, photo_path").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (readError || !current) return { error: t.errors.notFound };

  const values = parsed.data;
  const patch: Record<string, unknown> = { ...values, plate: values.plate.toUpperCase() };
  if (!formData.has("driver_id")) delete patch.driver_id;
  if (values.mileage !== current.mileage) patch.mileage_updated_at = values.mileage != null ? new Date().toISOString() : null;

  let oldPhoto: string | null = null;
  if (photo) {
    const path = await uploadPhoto(ctx, id, photo);
    if (path) { patch.photo_path = path; oldPhoto = current.photo_path; }
  } else if (formData.get("remove_photo") === "on" && current.photo_path) {
    patch.photo_path = null;
    oldPhoto = current.photo_path;
  }

  const { error } = await ctx.supabase.from("vehicles").update(patch).eq("id", id).eq("organization_id", ctx.org.id);
  if (error) return { error: dbErrorMessage(error, t, "vehicle"), data: keepValues(formData) };
  if (oldPhoto) await ctx.supabase.storage.from(PHOTO_BUCKET).remove([oldPhoto]);

  revalidatePath("/vehicles");
  revalidatePath(`/vehicles/${id}`);
  redirect(`/vehicles/${id}?saved=updated`);
}

export async function setVehicleArchived(id: string, archived: boolean): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const { error } = await ctx.supabase
    .from("vehicles")
    .update(archived ? { archived_at: new Date().toISOString(), status: "archived" } : { archived_at: null, status: "active" })
    .eq("id", id)
    .eq("organization_id", ctx.org.id);
  if (error) return { error: dbErrorMessage(error, t, "vehicle") };
  revalidatePath("/vehicles");
  redirect(`/vehicles/${id}?saved=${archived ? "archived" : "restored"}`);
}

export async function deleteVehicle(id: string): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };

  const prefix = `${ctx.org.id}/${id}`;
  const { data: files } = await ctx.supabase.storage.from(PHOTO_BUCKET).list(prefix);
  const { error, count } = await ctx.supabase.from("vehicles").delete({ count: "exact" }).eq("id", id).eq("organization_id", ctx.org.id);
  if (error) return { error: dbErrorMessage(error, t, "vehicle") };
  if (!count) return { error: t.errors.notFound };
  if (files?.length) await ctx.supabase.storage.from(PHOTO_BUCKET).remove(files.map((f) => `${prefix}/${f.name}`));

  revalidatePath("/vehicles");
  redirect("/vehicles?saved=deleted");
}
