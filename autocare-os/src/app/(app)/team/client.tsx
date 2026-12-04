"use client";

import { useActionState, useState, useTransition } from "react";
import { CopyField, SubmitButton } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import { Field, Input, Select } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import { INVITABLE_ROLES, MEMBER_ROLES, type ActionState, type MemberRole } from "@/lib/types";
import { changeRole, inviteMember } from "./actions";

export function InviteForm() {
  const { t } = useI18n();
  const [state, action] = useActionState(inviteMember, {} as ActionState);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {state.ok ? (
        <Notice tone="success">
          {state.message}
          {state.data?.link ? <div className="mt-2"><CopyField value={state.data.link} /></div> : null}
        </Notice>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
        <Field label={t.team.inviteEmail} htmlFor="invite-email" error={state.fieldErrors?.email}>
          <Input id="invite-email" name="email" type="email" required autoComplete="off" />
        </Field>
        <Field label={t.team.inviteRole} htmlFor="invite-role" error={state.fieldErrors?.role}>
          <Select id="invite-role" name="role" defaultValue="manager">
            {INVITABLE_ROLES.map((r) => <option key={r} value={r}>{t.roles[r]}</option>)}
          </Select>
        </Field>
      </div>
      <div><SubmitButton pendingLabel={t.common.saving}>{t.team.inviteSubmit}</SubmitButton></div>
    </form>
  );
}

export function RoleSelect({ userId, role, allowOwner }: { userId: string; role: MemberRole; allowOwner: boolean }) {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [value, setValue] = useState(role);
  return (
    <div className="flex flex-col items-end gap-1">
      <Select
        aria-label={t.team.changeRole}
        value={value}
        disabled={pending}
        className="h-9 w-40 text-[13.5px]"
        onChange={(e) => {
          const next = e.target.value as MemberRole;
          const prev = value;
          setValue(next);
          setError(null);
          start(async () => {
            const r = await changeRole(userId, next);
            if (r.error) { setError(r.error); setValue(prev); }
          });
        }}
      >
        {MEMBER_ROLES.filter((r) => (allowOwner || r !== "owner" || role === "owner") && (r !== "driver" || role === "driver")).map((r) => <option key={r} value={r}>{t.roles[r]}</option>)}
      </Select>
      {error ? <p className="max-w-[240px] text-end text-[12.5px] text-danger-700">{error}</p> : null}
    </div>
  );
}
