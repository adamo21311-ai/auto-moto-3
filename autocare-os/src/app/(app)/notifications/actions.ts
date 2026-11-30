"use server";

import { revalidatePath } from "next/cache";
import { getAppContext } from "@/lib/context";

export async function markAllRead() {
  const ctx = await getAppContext();
  await ctx.supabase.rpc("mark_notifications_read", { p_org: ctx.org.id, p_ids: null });
  revalidatePath("/", "layout");
}
