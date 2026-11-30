"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import { Field, Input, Textarea } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import type { ActionState } from "@/lib/types";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;
type Defaults = Partial<Record<"full_name" | "email" | "phone" | "license_number" | "license_expires_at" | "notes", string | null>>;

export function DriverForm({ action, defaults, submitLabel }: { action: Action; defaults?: Defaults; submitLabel: string }) {
  const { t } = useI18n();
  const f = t.drivers.fields;
  const [state, formAction] = useActionState(action, {} as ActionState);
  const fe = state.fieldErrors ?? {};
  const v = (k: keyof Defaults) => state.data?.[k] ?? defaults?.[k] ?? "";
  const opt = { optional: true, optionalLabel: t.common.optional };
  return (
    <form key={JSON.stringify(state.data ?? null)} action={formAction} className="grid gap-4 sm:grid-cols-2" noValidate>
      {state.error ? <Notice tone="danger" className="sm:col-span-2">{state.error}</Notice> : null}
      <Field label={f.fullName} htmlFor="d-full_name" error={fe.full_name}><Input id="d-full_name" name="full_name" required defaultValue={v("full_name")} /></Field>
      <Field label={f.email} htmlFor="d-email" error={fe.email} {...opt}><Input id="d-email" name="email" type="email" defaultValue={v("email")} /></Field>
      <Field label={f.phone} htmlFor="d-phone" error={fe.phone} {...opt}><Input id="d-phone" name="phone" type="tel" defaultValue={v("phone")} /></Field>
      <Field label={f.licenseNumber} htmlFor="d-license" error={fe.license_number} {...opt}><Input id="d-license" name="license_number" defaultValue={v("license_number")} /></Field>
      <Field label={f.licenseExpiresAt} htmlFor="d-license-exp" error={fe.license_expires_at} {...opt}><Input id="d-license-exp" name="license_expires_at" type="date" defaultValue={v("license_expires_at")} /></Field>
      <Field label={f.notes} htmlFor="d-notes" error={fe.notes} {...opt} className="sm:col-span-2"><Textarea id="d-notes" name="notes" defaultValue={v("notes")} maxLength={1000} /></Field>
      <div className="sm:col-span-2"><SubmitButton pendingLabel={t.common.saving}>{submitLabel}</SubmitButton></div>
    </form>
  );
}
