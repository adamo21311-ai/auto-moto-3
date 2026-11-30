"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { storeDocument } from "@/lib/documents";
import { dbErrorMessage } from "@/lib/errors";
import { DOCUMENT_BUCKET, readFile } from "@/lib/files";
import { can, type ActionState } from "@/lib/types";
import { documentSchema, fieldErrors, formToObject } from "@/lib/validation";

export async function uploadDocument(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const raw = formToObject(formData);
  const parsed = documentSchema.safeParse(raw);
  const keep = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t), data: keep };
  const file = readFile(formData, "file");
  if (!file) return { error: t.documents.fileRequired, fieldErrors: { file: t.documents.fileRequired }, data: keep };
  if (parsed.data.vehicle_id) {
    const { data: v } = await ctx.supabase.from("vehicles").select("id").eq("id", parsed.data.vehicle_id).eq("organization_id", ctx.org.id).maybeSingle();
    if (!v) return { error: t.errors.notFound, data: keep };
  }
  const stored = await storeDocument(ctx, file, parsed.data);
  if ("error" in stored) {
    const msg = stored.error === "db" ? dbErrorMessage(stored.dbError, t) : t.errors[stored.error];
    return { error: msg, fieldErrors: { file: msg }, data: keep };
  }
  revalidatePath("/documents");
  const back = formData.get("return_to");
  redirect(typeof back === "string" && back.startsWith("/vehicles/") ? `${back}&saved=document_uploaded` : "/documents?saved=document_uploaded");
}

export async function deleteDocument(id: string): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const { data: doc } = await ctx.supabase.from("vehicle_documents").select("id, file_path").eq("id", id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!doc) return { error: t.errors.notFound };
  const { error } = await ctx.supabase.from("vehicle_documents").delete().eq("id", id).eq("organization_id", ctx.org.id);
  if (error) return { error: dbErrorMessage(error, t) };
  await ctx.supabase.storage.from(DOCUMENT_BUCKET).remove([doc.file_path]);
  revalidatePath("/documents");
  redirect("/documents?saved=document_deleted");
}
