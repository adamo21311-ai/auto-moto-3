"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { storeDocument } from "@/lib/documents";
import { dbErrorMessage } from "@/lib/errors";
import { readFile } from "@/lib/files";
import { can, type ActionState } from "@/lib/types";
import { fieldErrors, formToObject, maintenanceSchema } from "@/lib/validation";

function keep(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") out[k] = v;
  return out;
}

/** Shared by the maintenance form and the AI invoice flow (which passes an already stored invoice). */
async function save(id: string | null, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const parsed = maintenanceSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: t.errors.invalidForm, fieldErrors: fieldErrors(parsed.error, t), data: keep(formData) };
  const values = parsed.data;

  // The vehicle must belong to the current organization (also enforced by a composite foreign key).
  const { data: vehicle } = await ctx.supabase.from("vehicles").select("id, plate").eq("id", values.vehicle_id).eq("organization_id", ctx.org.id).maybeSingle();
  if (!vehicle) return { error: t.errors.notFound, data: keep(formData) };

  let invoiceId: string | null | undefined;
  const existingInvoice = formData.get("invoice_document_id");
  if (typeof existingInvoice === "string" && existingInvoice) {
    const { data: doc } = await ctx.supabase.from("vehicle_documents").select("id").eq("id", existingInvoice).eq("organization_id", ctx.org.id).maybeSingle();
    if (doc) {
      invoiceId = doc.id;
      // file the invoice under the confirmed vehicle
      await ctx.supabase.from("vehicle_documents").update({ vehicle_id: values.vehicle_id, issued_at: values.performed_at }).eq("id", doc.id);
    }
  }
  const file = readFile(formData, "invoice");
  if (file) {
    const stored = await storeDocument(ctx, file, {
      title: `${t.documents.types.invoice} ${vehicle.plate} ${values.performed_at}`,
      type: "invoice",
      vehicle_id: values.vehicle_id,
      issued_at: values.performed_at,
    });
    if ("error" in stored) {
      const msg = stored.error === "db" ? dbErrorMessage(stored.dbError, t) : t.errors[stored.error];
      return { error: msg, fieldErrors: { invoice: msg }, data: keep(formData) };
    }
    invoiceId = stored.doc.id;
  }

  const row = { ...values, ...(invoiceId !== undefined ? { invoice_document_id: invoiceId } : {}) };
  const res = id
    ? await ctx.supabase.from("maintenance_records").update(row).eq("id", id).eq("organization_id", ctx.org.id).select("id").single()
    : await ctx.supabase.from("maintenance_records").insert({ ...row, organization_id: ctx.org.id, created_by: ctx.user.id }).select("id").single();
  if (res.error) return { error: dbErrorMessage(res.error, t), data: keep(formData) };

  revalidatePath("/maintenance");
  revalidatePath(`/vehicles/${values.vehicle_id}`);
  const back = formData.get("return_to");
  const target = typeof back === "string" && back.startsWith("/vehicles/") ? back : "/maintenance";
  redirect(`${target}${target.includes("?") ? "&" : "?"}saved=${id ? "maintenance_updated" : "maintenance_created"}`);
}

export async function createMaintenance(_: ActionState, formData: FormData) {
  return save(null, formData);
}

export async function updateMaintenance(id: string, _: ActionState, formData: FormData) {
  return save(id, formData);
}

export async function deleteMaintenance(id: string): Promise<ActionState> {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  if (!can.writeFleet(ctx.role)) return { error: t.errors.forbidden };
  const { error, count } = await ctx.supabase.from("maintenance_records").delete({ count: "exact" }).eq("id", id).eq("organization_id", ctx.org.id);
  if (error) return { error: dbErrorMessage(error, t) };
  if (!count) return { error: t.errors.notFound };
  revalidatePath("/maintenance");
  redirect("/maintenance?saved=maintenance_deleted");
}
