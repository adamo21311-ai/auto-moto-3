import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export const PHOTO_BUCKET = "vehicle-photos";
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/** Short-lived signed URLs for private files (never public links). */
export async function signedUrls(supabase: SupabaseClient, bucket: string, paths: Array<string | null | undefined>, expiresIn = 3600) {
  const unique = [...new Set(paths.filter((p): p is string => !!p))];
  if (!unique.length) return {} as Record<string, string>;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(unique, expiresIn);
  if (error) {
    console.error("[storage] sign", error.message);
    return {};
  }
  const out: Record<string, string> = {};
  for (const row of data ?? []) if (row.path && row.signedUrl) out[row.path] = row.signedUrl;
  return out;
}
