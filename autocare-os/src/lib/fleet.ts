import "server-only";
import type { AppContext } from "./context";

/** Live (non-archived) vehicles of the current organization, for select inputs. */
export async function vehicleOptions(ctx: AppContext) {
  const { data } = await ctx.supabase
    .from("vehicles").select("id, plate, brand, model").eq("organization_id", ctx.org.id).is("archived_at", null).order("plate");
  return (data ?? []).map((v: { id: string; plate: string; brand: string | null; model: string | null }) => ({
    id: v.id, plate: v.plate, label: [v.brand, v.model].filter(Boolean).join(" "),
  }));
}
