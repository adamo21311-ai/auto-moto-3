import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { CLAUDE_MODEL, claude, fileBlock } from "./claude";

/**
 * AutoCare Intelligence. AI_PROVIDER = "claude" (default when ANTHROPIC_API_KEY is set) | "demo".
 * Outputs are suggestions: every extraction is shown to the user for confirmation before anything is saved.
 */
export function aiProvider(): "claude" | "demo" | null {
  const p = process.env.AI_PROVIDER;
  if (p === "demo") return "demo";
  if (claude()) return "claude";
  return null;
}

const KINDS = ["oil_change", "filters", "tires", "brakes", "battery", "timing_belt", "fluids", "technical_inspection", "service", "repair", "other"] as const;

const InvoiceSchema = z.object({
  is_vehicle_invoice: z.boolean(),
  total_amount: z.number().nullable(),
  currency: z.string().nullable(),
  date: z.string().nullable(),
  mileage: z.number().nullable(),
  plate: z.string().nullable(),
  vin: z.string().nullable(),
  garage_name: z.string().nullable(),
  kind: z.enum(KINDS).nullable(),
  description: z.string().nullable(),
});
export type InvoiceExtraction = z.infer<typeof InvoiceSchema>;

export async function extractInvoice(file: Buffer, mime: string): Promise<{ provider: string; demo: boolean; data: InvoiceExtraction }> {
  const provider = aiProvider();
  if (!provider) throw new Error("AI_NOT_CONFIGURED");
  if (provider === "demo") {
    return {
      provider, demo: true,
      data: { is_vehicle_invoice: true, total_amount: 189.9, currency: "EUR", date: new Date().toISOString().slice(0, 10), mileage: null, plate: null, vin: null, garage_name: "Garage (démo)", kind: "oil_change", description: "Vidange + filtre à huile (exemple de démonstration)" },
    };
  }
  const response = await claude()!.beta.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { format: betaZodOutputFormat(InvoiceSchema), effort: "medium" },
    system: [
      "You extract data from vehicle repair and maintenance invoices for a fleet management app.",
      "Copy values exactly as written on the document. If a value is not printed on the document, return null: never estimate, infer or invent.",
      "total_amount: the final amount to pay including taxes, as a number. currency: ISO 4217 code if identifiable.",
      "date: the invoice or intervention date as YYYY-MM-DD. mileage: the odometer reading in km if printed.",
      "plate: the registration plate if printed. kind: the main type of work, only if clearly stated; otherwise null.",
      "description: a short summary (max 200 characters) of the work listed, in the document's language.",
      "is_vehicle_invoice: false if the document is not a vehicle-related invoice or receipt.",
    ].join("\n"),
    messages: [{ role: "user", content: [fileBlock(file, mime), { type: "text", text: "Extract the invoice data." }] }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("AI_NO_RESULT");
  const d = response.parsed_output;
  // Defensive clean-up of what the model returned.
  return {
    provider, demo: false,
    data: {
      ...d,
      total_amount: d.total_amount != null && d.total_amount >= 0 && d.total_amount < 10_000_000 ? Math.round(d.total_amount * 100) / 100 : null,
      date: d.date && /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : null,
      mileage: d.mileage != null && Number.isInteger(d.mileage) && d.mileage >= 0 && d.mileage < 5_000_000 ? d.mileage : null,
      currency: d.currency && /^[A-Z]{3}$/.test(d.currency) ? d.currency : null,
      description: d.description?.slice(0, 500) ?? null,
    },
  };
}

const ReportSchema = z.object({
  summary: z.string(),
  observations: z.array(z.object({ title: z.string(), detail: z.string(), severity: z.enum(["info", "warning"]) })),
  recommendations: z.array(z.string()),
});
export type ReportContent = z.infer<typeof ReportSchema>;

/** Writes a readable report around facts computed in SQL. The model may not add facts of its own. */
export async function writeReport(facts: unknown, locale: "fr" | "en", currency: string): Promise<{ provider: string; content: ReportContent }> {
  const provider = aiProvider();
  if (!provider) throw new Error("AI_NOT_CONFIGURED");
  if (provider === "demo") {
    return {
      provider,
      content: {
        summary: locale === "fr" ? "Rapport de démonstration : ce texte est un exemple et n'a pas été rédigé par une IA." : "Demo report: this text is a sample and was not written by an AI.",
        observations: [],
        recommendations: [],
      },
    };
  }
  const response = await claude()!.beta.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { format: betaZodOutputFormat(ReportSchema), effort: "medium" },
    system: [
      `You write short, practical fleet cost reports for vehicle managers, in ${locale === "fr" ? "French" : "English"}. Amounts are in ${currency}.`,
      "Use only the facts in the JSON you are given. Do not add numbers, causes or events that are not in it.",
      "Never present a prediction as a certain mechanical diagnosis: phrase mechanical hypotheses as points to check with a professional.",
      "If the data is too thin to conclude, say so plainly. Keep the summary under 80 words; at most 5 observations and 5 recommendations.",
    ].join("\n"),
    messages: [{ role: "user", content: `Facts (JSON):\n${JSON.stringify(facts)}` }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("AI_NO_RESULT");
  return { provider, content: response.parsed_output };
}
