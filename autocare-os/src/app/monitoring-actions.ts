"use server";

import { logError } from "@/lib/monitoring";
import { createClient } from "@/lib/supabase/server";

/** Client-side render errors (the server side is already captured by instrumentation.ts). Signed-in users only. */
export async function reportClientError(message: string, digest: string | null, path: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  // Errors that came from the server carry a digest and are already logged there.
  if (digest) return;
  await logError("client", new Error(String(message).slice(0, 500)), { path: String(path).slice(0, 300), userId: user.id });
}
