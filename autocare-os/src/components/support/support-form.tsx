"use client";

import { useActionState } from "react";
import { submitSupportTicket } from "@/app/support-actions";
import { SubmitButton } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import type { ActionState } from "@/lib/types";

/** Support request form; `signedIn` hides the identity fields (the account e-mail is used). */
export function SupportForm({ signedIn }: { signedIn: boolean }) {
  const { t } = useI18n();
  const s = t.xSupport;
  const [state, action] = useActionState(submitSupportTicket, {} as ActionState);
  const fe = state.fieldErrors ?? {};
  if (state.ok) return <Notice tone="success">{state.message}</Notice>;
  return (
    <form key={JSON.stringify(state.data ?? null)} action={action} className="flex flex-col gap-4" noValidate>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {signedIn ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={s.name} htmlFor="support-name" optional optionalLabel={t.common.optional}><Input id="support-name" name="name" autoComplete="name" defaultValue={state.data?.name} /></Field>
          <Field label={s.email} htmlFor="support-email" error={fe.email}><Input id="support-email" name="email" type="email" autoComplete="email" required defaultValue={state.data?.email} /></Field>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-[200px_minmax(0,1fr)]">
        <Field label={s.category} htmlFor="support-category">
          <Select id="support-category" name="category" defaultValue={state.data?.category ?? "question"}>
            {(Object.keys(s.categories) as Array<keyof typeof s.categories>).map((k) => <option key={k} value={k}>{s.categories[k]}</option>)}
          </Select>
        </Field>
        <Field label={s.subject} htmlFor="support-subject" error={fe.subject}><Input id="support-subject" name="subject" maxLength={200} required defaultValue={state.data?.subject} /></Field>
      </div>
      <Field label={s.message} htmlFor="support-message" error={fe.message}><Textarea id="support-message" name="message" maxLength={5000} rows={6} required defaultValue={state.data?.message} /></Field>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <p className="text-[12.5px] text-mute">{s.privacy}</p>
      <div><SubmitButton pendingLabel={t.common.saving}>{s.send}</SubmitButton></div>
    </form>
  );
}
