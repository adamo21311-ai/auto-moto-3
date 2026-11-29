"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import { ACCOUNT_TYPES, type AccountType, type ActionState } from "@/lib/types";
import { createOrganization } from "./actions";

export function OnboardingForm() {
  const { t } = useI18n();
  const [state, action] = useActionState(createOrganization, {} as ActionState);
  const [type, setType] = useState<AccountType>("fleet");
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold text-ink-soft">{t.auth.accountType}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {ACCOUNT_TYPES.map((value) => (
            <label key={value} className={cn("flex cursor-pointer flex-col gap-1 rounded-[12px] border px-3.5 py-3", type === value ? "border-electric-600 bg-electric-50" : "border-line-strong bg-surface")}>
              <span className="flex items-center gap-2 text-[14px] font-semibold">
                <input type="radio" name="account_type" value={value} checked={type === value} onChange={() => setType(value)} className="accent-[var(--color-electric-600)]" />
                {t.auth.accountTypes[value]}
              </span>
              <span className="text-[12.5px] text-mute">{t.auth.accountTypeHints[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t.auth.organizationName} htmlFor="name" hint={t.auth.organizationNameHint} error={state.fieldErrors?.name}>
        <Input id="name" name="name" required autoFocus />
      </Field>
      <SubmitButton size="lg" pendingLabel={t.common.saving}>{t.onboarding.submit}</SubmitButton>
    </form>
  );
}
