import "server-only";
import type { AppContext } from "./context";
import { DOCUMENT_BUCKET } from "./files";
import { signedUrls } from "./storage";
import type { MaintenanceRow } from "@/components/app/maintenance-list";

/** Loads work orders with their vehicle plate and a signed link to the invoice, if any. */
export async function loadMaintenance(ctx: AppContext, filters: { vehicleId?: string | null; kind?: string | null; excludeKind?: string; limit?: number }) {
  let q = ctx.supabase
    .from("maintenance_records")
    .select("id, vehicle_id, kind, title, description, performed_at, mileage, cost, garage_name, next_due_date, next_due_mileage, vehicle:vehicles(plate), invoice:vehicle_documents(file_path)")
    .eq("organization_id", ctx.org.id)
    .order("performed_at", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(filters.limit ?? 300);
  if (filters.vehicleId) q = q.eq("vehicle_id", filters.vehicleId);
  if (filters.kind) q = q.eq("kind", filters.kind);
  if (filters.excludeKind) q = q.neq("kind", filters.excludeKind);
  const { data, error } = await q;
  if (error) console.error("[maintenance]", error.message);
  const rows = (data ?? []) as unknown as Array<MaintenanceRow & { vehicle: { plate: string } | null; invoice: { file_path: string } | null }>;
  const urls = await signedUrls(ctx.supabase, DOCUMENT_BUCKET, rows.map((r) => r.invoice?.file_path));
  return {
    error,
    rows: rows.map((r) => ({ ...r, plate: r.vehicle?.plate, invoice_url: r.invoice ? urls[r.invoice.file_path] : null })) as MaintenanceRow[],
  };
}
