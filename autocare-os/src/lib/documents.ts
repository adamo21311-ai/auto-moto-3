import "server-only";
import type { AppContext } from "./context";
import { checkFile, DOCUMENT_BUCKET, DOCUMENT_MAX_BYTES, DOCUMENT_TYPES, safeFileName } from "./files";

export interface StoredDocument {
  id: string;
  path: string;
  buffer: Buffer;
  mime: string;
}

/** Validates and stores a file in the private documents bucket, then records it. */
export async function storeDocument(
  ctx: AppContext,
  file: File,
  meta: { title: string; type: string; vehicle_id: string | null; issued_at?: string | null; expires_at?: string | null },
): Promise<{ doc: StoredDocument } | { error: "fileTooLarge" | "fileType" | "db"; dbError?: { code?: string; message?: string } }> {
  const checked = await checkFile(file, DOCUMENT_TYPES, DOCUMENT_MAX_BYTES);
  if ("error" in checked) return { error: checked.error };
  const path = `${ctx.org.id}/${meta.vehicle_id ?? "general"}/${crypto.randomUUID()}-${safeFileName(file.name || `document.${checked.ext}`)}`;
  const up = await ctx.supabase.storage.from(DOCUMENT_BUCKET).upload(path, checked.buffer, { contentType: checked.mime });
  if (up.error) return { error: "db", dbError: { message: up.error.message } };
  const { data, error } = await ctx.supabase
    .from("vehicle_documents")
    .insert({
      organization_id: ctx.org.id,
      vehicle_id: meta.vehicle_id,
      type: meta.type,
      title: meta.title,
      file_path: path,
      mime_type: checked.mime,
      size_bytes: checked.buffer.length,
      issued_at: meta.issued_at ?? null,
      expires_at: meta.expires_at ?? null,
      created_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    await ctx.supabase.storage.from(DOCUMENT_BUCKET).remove([path]);
    return { error: "db", dbError: error ?? undefined };
  }
  return { doc: { id: data.id, path, buffer: checked.buffer, mime: checked.mime } };
}
