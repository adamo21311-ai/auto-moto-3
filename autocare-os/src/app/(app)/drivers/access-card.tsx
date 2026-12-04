"use client";

import { useActionState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { CopyField, SubmitButton } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import type { ActionState } from "@/lib/types";
import { inviteDriver, revokeDriverInvitation } from "./actions";

export function DriverAccessCard({ driverId, linkedEmail, pendingEmail, defaultEmail, vehicles }: { driverId: string; linkedEmail: string | null; pendingEmail: string | null; defaultEmail: string | null; vehicles: string[] }) {
  const { t } = useI18n();
  const a = t.xDriverAccess;
  const [state, action] = useActionState(inviteDriver.bind(null, driverId), {} as ActionState);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2 className="text-[17px] font-bold text-ink">{a.title}</h2>
        <p className="text-[13.5px] text-mute">{a.help}</p>
      </div>
      <p className="text-[14px] text-ink-soft">{vehicles.length ? fmt(a.vehicles, { list: vehicles.join(", ") }) : a.noVehicles}</p>
      {linkedEmail ? <Notice tone="success">{fmt(a.linked, { email: linkedEmail })}</Notice> : (
        <>
          {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
          {state.ok ? (
            <Notice tone="success">
              {state.message}
              {state.data?.link ? <div className="mt-2"><CopyField value={state.data.link} /></div> : null}
            </Notice>
          ) : pendingEmail ? (
            <div className="flex flex-wrap items-center gap-3">
              <Notice tone="info">{fmt(a.pending, { email: pendingEmail })}</Notice>
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => start(async () => { await revokeDriverInvitation(driverId); })}>{a.revoke}</Button>
            </div>
          ) : null}
          <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
            <div className="flex-1">
              <Field label={a.email} htmlFor="driver-invite-email" error={state.fieldErrors?.email}>
                <Input id="driver-invite-email" name="email" type="email" defaultValue={defaultEmail ?? ""} autoComplete="off" />
              </Field>
            </div>
            <SubmitButton pendingLabel={t.common.saving}>{a.invite}</SubmitButton>
          </form>
        </>
      )}
    </div>
  );
}
