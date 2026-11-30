import "server-only";

export const DOCUMENT_BUCKET = "documents";
export const DOCUMENT_MAX_BYTES = 15 * 1024 * 1024;
export const SCAN_MAX_BYTES = 8 * 1024 * 1024;
export const DOCUMENT_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export function readFile(formData: FormData, name: string): File | null {
  const f = formData.get(name);
  return f instanceof File && f.size > 0 ? f : null;
}

/** Checks the declared type AND the file's magic bytes, so a renamed file cannot slip through. */
export async function checkFile(file: File, allowed: Record<string, string>, maxBytes: number): Promise<{ error: "fileTooLarge" | "fileType" } | { buffer: Buffer; ext: string; mime: string }> {
  if (file.size > maxBytes) return { error: "fileTooLarge" };
  const ext = allowed[file.type];
  if (!ext) return { error: "fileType" };
  const buffer = Buffer.from(await file.arrayBuffer());
  const sniffed = sniff(buffer);
  if (sniffed !== file.type) return { error: "fileType" };
  return { buffer, ext, mime: file.type };
}

function sniff(b: Buffer): string | null {
  if (b.length >= 4 && b.subarray(0, 4).toString("latin1") === "%PDF") return "application/pdf";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length >= 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

export function safeFileName(name: string): string {
  return name.normalize("NFKD").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").slice(-80) || "file";
}
