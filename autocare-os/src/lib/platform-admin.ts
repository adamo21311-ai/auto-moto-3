import "server-only";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Platform staff only (rows in public.platform_admins, added by SQL). Anyone else gets a 404 so the
 * area is not even revealed. Data is then read with the service role, on the server only.
 */
export async function requirePlatformAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();
  const { data: ok } = await supabase.rpc("is_platform_admin");
  if (ok !== true) notFound();
  return { user, admin: createAdminClient() };
}
