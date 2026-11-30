"use client";

import { AlertTriangle, CircleAlert, Gauge } from "lucide-react";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import { Field, Input, Textarea } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import type { ActionState } from "@/lib/types";
import { submitDriverReport } from "./actions";

const KINDS = [
  { value: "problem", Icon: CircleAlert },
  { value: "mileage", Icon: Gauge },
  { value: "incident", Icon: AlertTriangle },
] as const;

export function DriverReportForm({ token }: { token: string }) {
  const { t } = useI18n();
  const d = t.driverForm;
  const [state, action] = useActionState(submitDriverReport.bind(null, token), {} as ActionState);
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>((state.data?.kind as "problem") ?? "problem");
  const fe = state.fieldErrors ?? {};

  if (state.ok) {
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="success">{state.message}</Notice>
        <Button variant="secondary" onClick={() => location.reload()}>{d.another}</Button>
      </div>
    );
  }
  return (
    <form key={JSON.stringify(state.data ?? null)} action={action} className="flex flex-col gap-4" noValidate>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold text-ink-soft">{d.kind}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {KINDS.map(({ value, Icon }) => (
            <label key={value} className={cn("flex cursor-pointer flex-col gap-1 rounded-[12px] border px-3.5 py-3", kind === value ? "border-electric-600 bg-electric-50" : "border-line-strong")}>
              <span className="flex items-center gap-2 text-[14.5px] font-semibold">
                <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="accent-[var(--color-electric-600)]" />
                <Icon className="h-4 w-4" aria-hidden />{d.kinds[value]}
              </span>
              <span className="text-[12.5px] text-mute">{d.kindHints[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={d.mileage} htmlFor="mileage" error={fe.mileage} optional={kind !== "mileage"} optionalLabel={t.common.optional}>
        <Input id="mileage" name="mileage" type="number" inputMode="numeric" min={0} defaultValue={state.data?.mileage} required={kind === "mileage"} />
      </Field>
      <Field label={d.description} htmlFor="description" error={fe.description} optional={kind === "mileage"} optionalLabel={t.common.optional}>
        <Textarea id="description" name="description" maxLength={4000} defaultValue={state.data?.description} />
      </Field>
      <Field label={d.photos} htmlFor="photos" error={fe.photos} optional optionalLabel={t.common.optional}>
        <Input id="photos" name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp" capture="environment" className="py-2 text-[13.5px]" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={d.name} htmlFor="reporter_name" optional optionalLabel={t.common.optional}><Input id="reporter_name" name="reporter_name" autoComplete="name" defaultValue={state.data?.reporter_name} /></Field>
        <Field label={d.contact} htmlFor="reporter_contact" optional optionalLabel={t.common.optional}><Input id="reporter_contact" name="reporter_contact" autoComplete="tel" defaultValue={state.data?.reporter_contact} /></Field>
      </div>
      <p className="text-[12.5px] text-mute">{d.privacy}</p>
      <SubmitButton size="lg" pendingLabel={t.common.saving}>{d.submit}</SubmitButton>
    </form>
  );
}
