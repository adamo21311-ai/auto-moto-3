import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/** Shared Claude client. Returns null when no key is configured, so callers can fall back to manual entry. */
let client: Anthropic | null | undefined;
export function claude(): Anthropic | null {
  if (client === undefined) client = process.env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }) : null;
  return client;
}

export const CLAUDE_MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

/** Builds the content block for an uploaded image or PDF. */
export function fileBlock(data: Buffer, mime: string): Anthropic.Beta.BetaContentBlockParam {
  const b64 = data.toString("base64");
  if (mime === "application/pdf") {
    return { type: "document", source: { type: "base64", media_type: "application/pdf", data: b64 } };
  }
  return { type: "image", source: { type: "base64", media_type: mime as "image/jpeg" | "image/png" | "image/webp", data: b64 } };
}
