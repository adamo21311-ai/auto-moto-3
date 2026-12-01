"use client";

import { Trash2 } from "lucide-react";
import { useActionState } from "react";
import { ConfirmAction, SubmitButton } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import { Field, Input, Select } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import { localeNames, locales } from "@/i18n/config";
import type { ActionState } from "@/lib/types";
import { changePassword, deleteAccount, deleteOrganization, updateOrganization, updateProfile } from "./actions";

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <Notice tone="danger">{state.error}</Notice>;
  if (state.ok && state.message) return <Notice tone="success">{state.message}</Notice>;
  return null;
}

export function ProfileForm({ fullName, locale, email, emailNotifications }: { fullName: string; locale: string; email: string; emailNotifications: boolean }) {
  const { t } = useI18n();
  const [state, action] = useActionState(updateProfile, {} as ActionState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Feedback state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.auth.fullName} htmlFor="full_name" error={state.fieldErrors?.full_name}>
          <Input id="full_name" name="full_name" defaultValue={fullName} required autoComplete="name" />
        </Field>
        <Field label={t.auth.email} htmlFor="email-ro">
          <Input id="email-ro" value={email} readOnly disabled />
        </Field>
        <Field label={t.common.language} htmlFor="locale">
          <Select id="locale" name="locale" defaultValue={locale}>
            {locales.map((l) => <option key={l} value={l}>{localeNames[l]}</option>)}
          </Select>
        </Field>
      </div>
      <label className="flex items-center gap-2 text-[14px] text-ink-soft">
        <input type="checkbox" name="email_notifications" defaultChecked={emailNotifications} className="h-4 w-4 accent-[var(--color-electric-600)]" />
        {t.notifications.emailPref}
      </label>
      <div><SubmitButton pendingLabel={t.common.saving}>{t.common.save}</SubmitButton></div>
    </form>
  );
}

export function PasswordForm() {
  const { t } = useI18n();
  const [state, action] = useActionState(changePassword, {} as ActionState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Feedback state={state} />
      <Field label={t.auth.password} htmlFor="new-password" hint={t.auth.passwordHint} error={state.fieldErrors?.password} className="sm:max-w-sm">
        <Input id="new-password" name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <div><SubmitButton variant="secondary" pendingLabel={t.common.saving}>{t.settings.changePassword}</SubmitButton></div>
    </form>
  );
}

export function OrganizationForm({ org, disabled }: { org: { name: string; currency: string; country: string | null; locale: string }; disabled: boolean }) {
  const { t } = useI18n();
  const [state, action] = useActionState(updateOrganization, {} as ActionState);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <Feedback state={state} />
      <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
        <Field label={t.auth.organizationName} htmlFor="org-name" error={fe.name} className="sm:col-span-2">
          <Input id="org-name" name="name" defaultValue={org.name} required />
        </Field>
        <Field label={t.settings.currency} htmlFor="currency" error={fe.currency}>
          <Select id="currency" name="currency" defaultValue={org.currency}>
            {["EUR", "USD", "GBP", "CHF", "CAD", "MAD", "XOF"].map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label={t.settings.country} htmlFor="country" error={fe.country}>
          <Input id="country" name="country" defaultValue={org.country ?? ""} maxLength={2} className="uppercase" />
        </Field>
        <Field label={t.settings.defaultLanguage} htmlFor="org-locale">
          <Select id="org-locale" name="locale" defaultValue={org.locale}>
            {locales.map((l) => <option key={l} value={l}>{localeNames[l]}</option>)}
          </Select>
        </Field>
      </fieldset>
      {!disabled ? <div><SubmitButton pendingLabel={t.common.saving}>{t.common.save}</SubmitButton></div> : null}
    </form>
  );
}

export function DeleteOrganization({ name }: { name: string }) {
  const { t } = useI18n();
  return (
    <ConfirmAction
      action={async () => deleteOrganization(name)}
      label={t.settings.deleteOrg}
      message={t.settings.deleteOrgBody}
      requireText={name}
      requireTextLabel={`${t.settings.deleteOrgConfirm} : ${name}`}
      variant="danger"
      icon={<Trash2 className="h-4 w-4" />}
    />
  );
}

export function DeleteAccount() {
  const { t, locale } = useI18n();
  const word = locale === "fr" ? "SUPPRIMER" : "DELETE";
  return (
    <ConfirmAction
      action={async () => deleteAccount(word)}
      label={t.myData.delete}
      message={t.myData.deleteBody}
      requireText={word}
      requireTextLabel={t.myData.deleteConfirm}
      variant="danger"
      icon={<Trash2 className="h-4 w-4" />}
    />
  );
}
