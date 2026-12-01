"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Field, Input } from "@/components/ui/form";
import { Notice } from "@/components/ui/feedback";
import { SubmitButton } from "@/components/ui/client";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { cn } from "@/lib/cn";
import { ACCOUNT_TYPES, type AccountType, type ActionState } from "@/lib/types";
import { forgotPassword, login, resetPassword, signup } from "./actions";

const initial: ActionState = {};

function Heading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-7">
      <h1 className="text-[26px] font-bold tracking-tight text-navy-900">{title}</h1>
      <p className="mt-1 text-[14.5px] text-mute">{subtitle}</p>
    </div>
  );
}

export function LoginForm({ next, linkError, deleted }: { next?: string; linkError?: boolean; deleted?: boolean }) {
  const { t } = useI18n();
  const [state, action] = useActionState(login, initial);
  return (
    <>
      <Heading title={t.auth.loginTitle} subtitle={t.auth.loginSubtitle} />
      <form action={action} className="flex flex-col gap-4" noValidate>
        {deleted && !state.error ? <Notice tone="success">{t.myData.deleted}</Notice> : null}
        {state.error ? <Notice tone="danger">{state.error}</Notice> : linkError ? <Notice tone="warning">{t.errors.linkInvalid}</Notice> : null}
        <input type="hidden" name="next" value={next ?? ""} />
        <Field label={t.auth.email} htmlFor="email" error={state.fieldErrors?.email}>
          <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.data?.email} aria-invalid={!!state.fieldErrors?.email} />
        </Field>
        <Field label={t.auth.password} htmlFor="password" error={state.fieldErrors?.password}>
          <Input id="password" name="password" type="password" autoComplete="current-password" required aria-invalid={!!state.fieldErrors?.password} />
        </Field>
        <div className="-mt-1 text-end">
          <Link href="/forgot-password" className="text-[13px] font-semibold text-electric-600 hover:underline">{t.auth.forgotPassword}</Link>
        </div>
        <SubmitButton size="lg" pendingLabel={t.common.loading}>{t.auth.submitLogin}</SubmitButton>
      </form>
      <p className="mt-6 text-center text-[14px] text-mute">
        {t.auth.noAccount}{" "}
        <Link href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"} className="font-semibold text-electric-600 hover:underline">{t.auth.signupLink}</Link>
      </p>
    </>
  );
}

export function SignupForm({ invite, inviteEmail }: { invite?: string; inviteEmail?: string }) {
  const { t } = useI18n();
  const [state, action] = useActionState(signup, initial);
  const [type, setType] = useState<AccountType>("fleet");

  if (state.ok && state.message === "check-email") {
    return (
      <>
        <Heading title={t.auth.checkEmailTitle} subtitle="" />
        <Notice tone="success">{fmt(t.auth.checkEmailBody, { email: state.data?.email ?? "" })}</Notice>
      </>
    );
  }

  const fe = state.fieldErrors ?? {};
  return (
    <>
      <Heading title={t.auth.signupTitle} subtitle={t.auth.signupSubtitle} />
      <form action={action} className="flex flex-col gap-4" noValidate>
        {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
        {invite ? <input type="hidden" name="invite" value={invite} /> : null}
        {!invite ? (
          <fieldset>
            <legend className="mb-2 text-[13px] font-semibold text-ink-soft">{t.auth.accountType}</legend>
            <div className="grid gap-2">
              {ACCOUNT_TYPES.map((value) => (
                <label key={value} className={cn("flex cursor-pointer items-start gap-3 rounded-[12px] border px-3.5 py-3 transition-colors", type === value ? "border-electric-600 bg-electric-50" : "border-line-strong bg-surface hover:border-navy-300")}>
                  <input type="radio" name="account_type" value={value} checked={type === value} onChange={() => setType(value)} className="mt-1 accent-[var(--color-electric-600)]" />
                  <span>
                    <span className="block text-[14px] font-semibold text-ink">{t.auth.accountTypes[value]}</span>
                    <span className="block text-[12.5px] text-mute">{t.auth.accountTypeHints[value]}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        <Field label={t.auth.fullName} htmlFor="full_name" error={fe.full_name}>
          <Input id="full_name" name="full_name" autoComplete="name" required defaultValue={state.data?.full_name} aria-invalid={!!fe.full_name} />
        </Field>
        {!invite ? (
          <Field label={t.auth.organizationName} htmlFor="organization_name" hint={t.auth.organizationNameHint} error={fe.organization_name}>
            <Input id="organization_name" name="organization_name" autoComplete="organization" required defaultValue={state.data?.organization_name} aria-invalid={!!fe.organization_name} />
          </Field>
        ) : null}
        <Field label={t.auth.email} htmlFor="email" error={fe.email}>
          <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.data?.email ?? inviteEmail} readOnly={!!inviteEmail} aria-invalid={!!fe.email} />
        </Field>
        <Field label={t.auth.password} htmlFor="password" hint={t.auth.passwordHint} error={fe.password}>
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required aria-invalid={!!fe.password} />
        </Field>
        <label className="flex items-start gap-2.5 text-[13.5px] text-ink-soft">
          <input type="checkbox" name="accept_terms" required className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-electric-600)]" aria-invalid={!!fe.accept_terms} />
          <span>
            {t.consent.label.split(/(\{terms\}|\{privacy\})/).map((part, i) =>
              part === "{terms}" ? <Link key={i} href="/legal/terms" target="_blank" className="font-semibold text-electric-600 hover:underline">{t.consent.terms}</Link>
              : part === "{privacy}" ? <Link key={i} href="/legal/privacy" target="_blank" className="font-semibold text-electric-600 hover:underline">{t.consent.privacy}</Link>
              : part)}
          </span>
        </label>
        {fe.accept_terms ? <p className="-mt-2 text-[13px] text-danger-700">{fe.accept_terms}</p> : null}
        <SubmitButton size="lg" pendingLabel={t.common.loading}>{t.auth.submitSignup}</SubmitButton>
      </form>
      <p className="mt-6 text-center text-[14px] text-mute">
        {t.auth.haveAccount}{" "}
        <Link href={invite ? `/login?next=${encodeURIComponent(`/invite/${invite}`)}` : "/login"} className="font-semibold text-electric-600 hover:underline">{t.auth.loginLink}</Link>
      </p>
    </>
  );
}

export function ForgotForm() {
  const { t } = useI18n();
  const [state, action] = useActionState(forgotPassword, initial);
  return (
    <>
      <Heading title={t.auth.forgotTitle} subtitle={t.auth.forgotSubtitle} />
      <form action={action} className="flex flex-col gap-4" noValidate>
        {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
        {state.ok ? <Notice tone="success">{state.message}</Notice> : null}
        <Field label={t.auth.email} htmlFor="email" error={state.fieldErrors?.email}>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <SubmitButton size="lg" pendingLabel={t.common.loading}>{t.auth.forgotSubmit}</SubmitButton>
      </form>
      <p className="mt-6 text-center text-[14px]">
        <Link href="/login" className="font-semibold text-electric-600 hover:underline">{t.auth.loginLink}</Link>
      </p>
    </>
  );
}

export function ResetForm() {
  const { t } = useI18n();
  const [state, action] = useActionState(resetPassword, initial);
  return (
    <>
      <Heading title={t.auth.resetTitle} subtitle={t.auth.passwordHint} />
      <form action={action} className="flex flex-col gap-4" noValidate>
        {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
        <Field label={t.auth.password} htmlFor="password" error={state.fieldErrors?.password}>
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
        <SubmitButton size="lg" pendingLabel={t.common.saving}>{t.auth.resetSubmit}</SubmitButton>
      </form>
    </>
  );
}
