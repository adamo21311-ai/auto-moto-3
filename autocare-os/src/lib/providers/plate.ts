import "server-only";
import { demoProvidersAllowed } from "./demo-guard";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { CLAUDE_MODEL, claude, fileBlock } from "./claude";

/**
 * Licence-plate recognition (OCR / ANPR) behind one interface.
 * AUTOSCAN_PROVIDER selects the service: "platerecognizer" | "claude" | "demo".
 * Without it, the first configured service is used; with none, AutoScan falls back to manual entry.
 */
export interface PlateCandidate {
  plate: string;
  confidence: number | null;
}
export interface PlateRecognitionResult {
  provider: string;
  demo: boolean;
  candidates: PlateCandidate[];
}
export interface PlateRecognizer {
  id: string;
  recognize(image: Buffer, mime: string, region?: string | null): Promise<PlateRecognitionResult>;
}

export const normalizePlate = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Formats a French SIV plate (AA123AA → AA-123-AA); other formats are returned as read. */
export function formatPlate(raw: string): string {
  const n = normalizePlate(raw);
  return /^[A-Z]{2}\d{3}[A-Z]{2}$/.test(n) ? `${n.slice(0, 2)}-${n.slice(2, 5)}-${n.slice(5)}` : raw.toUpperCase().trim();
}

const plateRecognizer: PlateRecognizer = {
  id: "platerecognizer",
  async recognize(image, mime, region) {
    const form = new FormData();
    form.append("upload", new Blob([new Uint8Array(image)], { type: mime }), "plate");
    if (region) form.append("regions", region.toLowerCase());
    const res = await fetch("https://api.platerecognizer.com/v1/plate-reader/", {
      method: "POST",
      headers: { Authorization: `Token ${process.env.PLATE_RECOGNIZER_TOKEN}` },
      body: form,
    });
    if (!res.ok) throw new Error(`platerecognizer ${res.status}`);
    const json = (await res.json()) as { results?: Array<{ plate: string; score: number; candidates?: Array<{ plate: string; score: number }> }> };
    const candidates: PlateCandidate[] = [];
    for (const r of json.results ?? []) {
      for (const c of [{ plate: r.plate, score: r.score }, ...(r.candidates ?? [])]) {
        const plate = formatPlate(c.plate);
        if (!candidates.some((x) => normalizePlate(x.plate) === normalizePlate(plate))) candidates.push({ plate, confidence: c.score });
      }
    }
    return { provider: this.id, demo: false, candidates: candidates.slice(0, 5) };
  },
};

const ClaudePlates = z.object({
  plates: z.array(z.object({ text: z.string(), confidence: z.number() })),
});

const claudeVision: PlateRecognizer = {
  id: "claude",
  async recognize(image, mime) {
    const c = claude();
    if (!c) throw new Error("ANTHROPIC_API_KEY missing");
    const response = await c.beta.messages.parse({
      model: CLAUDE_MODEL,
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { format: betaZodOutputFormat(ClaudePlates), effort: "low" },
      system:
        "You read vehicle registration plates in photos. Report only characters you can actually see on a plate. " +
        "If no plate is legible, return an empty list. Never guess hidden characters. confidence is between 0 and 1.",
      messages: [{ role: "user", content: [fileBlock(image, mime), { type: "text", text: "List the registration plates visible in this photo." }] }],
    });
    if (response.stop_reason === "refusal") return { provider: this.id, demo: false, candidates: [] };
    const plates = response.parsed_output?.plates ?? [];
    return {
      provider: this.id,
      demo: false,
      candidates: plates
        .filter((p) => normalizePlate(p.text).length >= 2)
        .map((p) => ({ plate: formatPlate(p.text), confidence: Math.max(0, Math.min(1, p.confidence)) }))
        .slice(0, 5),
    };
  },
};

/** Clearly labelled demonstration provider: always returns the same sample plate. */
const demo: PlateRecognizer = {
  id: "demo",
  async recognize() {
    return { provider: "demo", demo: true, candidates: [{ plate: "AB-123-CD", confidence: 0.99 }] };
  },
};

const REGISTRY: Record<string, { provider: PlateRecognizer; configured: () => boolean }> = {
  platerecognizer: { provider: plateRecognizer, configured: () => !!process.env.PLATE_RECOGNIZER_TOKEN },
  claude: { provider: claudeVision, configured: () => !!process.env.ANTHROPIC_API_KEY },
  demo: { provider: demo, configured: () => demoProvidersAllowed() },
};

export function getPlateRecognizer(): PlateRecognizer | null {
  const wanted = process.env.AUTOSCAN_PROVIDER;
  if (wanted && REGISTRY[wanted]?.configured()) return REGISTRY[wanted].provider;
  for (const key of ["platerecognizer", "claude"]) if (REGISTRY[key].configured()) return REGISTRY[key].provider;
  return null;
}
