"use client";

import { FileSearch, Sparkles } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/client";
import { Notice, Spinner } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import type { ActionState } from "@/lib/types";
import { analyzeInvoice, generateReport } from "./actions";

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
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <div>
        <Button disabled={pending} onClick={() => start(async () => { setError(null); const r = await generateReport(); if (r.error) setError(r.error); })}>
          {pending ? <Spinner /> : <Sparkles className="h-4 w-4" />}{pending ? t.assistant.reports.generating : t.assistant.reports.generate}
        </Button>
      </div>
    </div>
  );
}
