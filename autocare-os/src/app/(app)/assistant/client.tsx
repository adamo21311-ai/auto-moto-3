"use client";

import { FileSearch, Sparkles } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/client";
import { Notice, Spinner } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import type { ActionState } from "@/lib/types";
import { analyzeInvoice, askFleetQuestion, generateMonthlyReport, generateReport } from "./actions";

export function InvoiceUpload() {
  const { t } = useI18n();
  const a = t.assistant.invoice;
  const [state, action] = useActionState(analyzeInvoice, {} as ActionState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      <Field label={a.upload} htmlFor="invoice" hint={a.hint}>
        <Input id="invoice" name="invoice" type="file" required accept="application/pdf,image/jpeg,image/png,image/webp" capture="environment" className="py-2 text-[13.5px]" />
      </Field>
      <div><SubmitButton pendingLabel={a.analyzing}><FileSearch className="h-4 w-4" />{a.analyze}</SubmitButton></div>
    </form>
  );
}

export function GenerateReportButton() {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  const [which, setWhich] = useState<"month" | "year" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = (kind: "month" | "year") => start(async () => {
    setError(null);
    setWhich(kind);
    const r = kind === "month" ? await generateMonthlyReport() : await generateReport();
    if (r.error) setError(r.error);
  });
  return (
    <div className="flex flex-col gap-3">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} onClick={() => run("month")}>
          {pending && which === "month" ? <Spinner /> : <Sparkles className="h-4 w-4" />}{pending && which === "month" ? t.assistant.reports.generating : t.xAsk.monthlyReport}
        </Button>
        <Button variant="secondary" disabled={pending} onClick={() => run("year")}>
          {pending && which === "year" ? <Spinner /> : <Sparkles className="h-4 w-4" />}{pending && which === "year" ? t.assistant.reports.generating : t.xAsk.yearlyReport}
        </Button>
      </div>
    </div>
  );
}

export function AskFleet() {
  const { t } = useI18n();
  const a = t.xAsk;
  const [state, action] = useActionState(askFleetQuestion, {} as ActionState);
  const basis = state.data?.basis ? (JSON.parse(state.data.basis) as { vehicles: number; expenses: number; maintenance: number }) : null;
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-3">
        <label htmlFor="question" className="text-[15px] font-semibold text-ink">{a.title}</label>
        <p className="-mt-2 text-[13.5px] text-mute">{a.help}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input id="question" name="question" maxLength={500} placeholder={a.placeholder} defaultValue={state.data?.question} className="flex-1" />
          <SubmitButton pendingLabel={t.assistant.reports.generating}><Sparkles className="h-4 w-4" />{a.send}</SubmitButton>
        </div>
        <div className="flex flex-wrap gap-2">
          {a.examples.map((ex) => (
            <button key={ex} type="button" className="press rounded-full border border-line-strong px-3 py-1.5 text-[12.5px] font-medium text-ink-soft hover:border-electric-600 hover:text-electric-600"
              onClick={(e) => { const input = e.currentTarget.form?.elements.namedItem("question") as HTMLInputElement | null; if (input) { input.value = ex; input.focus(); } }}>
              {ex}
            </button>
          ))}
        </div>
      </form>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {state.ok && state.data?.answer ? (
        <div className="fade-up rounded-[18px] border border-electric-600/30 bg-electric-50 p-5" aria-live="polite">
          <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-electric-700"><Sparkles className="h-4 w-4" />{a.answer}</p>
          {state.data.demo ? <Notice tone="warning" className="mb-3">{t.assistant.demoMode}</Notice> : null}
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">{state.data.answer}</p>
          {state.data.missing ? <p className="mt-3 text-[13px] font-medium text-warning-700">{a.missing}</p> : null}
          {basis ? <p className="mt-3 text-[12.5px] text-mute">{fmt(a.basis, { vehicles: basis.vehicles, expenses: basis.expenses, maintenance: basis.maintenance })}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
