"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import { useI18n } from "@/i18n/client";
import type { ActionState } from "@/lib/types";
import { saveNotificationPrefs } from "./actions";

export function NotificationPrefsForm({ types, appOff, emailOff, emailEnabled }: { types: readonly string[]; appOff: string[]; emailOff: string[]; emailEnabled: boolean }) {
  const { t } = useI18n();
  const p = t.xPrefs;
  const labels = t.notifications.types as Record<string, string>;
  const [state, action] = useActionState(saveNotificationPrefs, {} as ActionState);
  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {state.ok ? <Notice tone="success">{state.message}</Notice> : null}
      <div className="overflow-x-auto">
        <table className="w-full text-[14px]">
          <thead>
            <tr className="text-start text-[12.5px] font-semibold text-mute">
              <th className="py-2 text-start font-semibold">{p.type}</th>
              <th className="w-24 py-2 text-center font-semibold">{p.inApp}</th>
              <th className="w-24 py-2 text-center font-semibold">{p.email}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {types.map((type) => (
              <tr key={type}>
                <td className="py-2.5 pe-2 text-ink">{labels[type] ?? type}</td>
                <td className="text-center"><input type="checkbox" name={`app:${type}`} defaultChecked={!appOff.includes(type)} aria-label={`${labels[type]} — ${p.inApp}`} className="h-4 w-4 accent-[var(--color-electric-600)]" /></td>
                <td className="text-center"><input type="checkbox" name={`email:${type}`} defaultChecked={!emailOff.includes(type)} disabled={!emailEnabled} aria-label={`${labels[type]} — ${p.email}`} className="h-4 w-4 accent-[var(--color-electric-600)]" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {emailEnabled ? null : <p className="text-[12.5px] text-mute">{t.notifications.emailPref} : {t.common.no}</p>}
      <div><SubmitButton pendingLabel={t.common.saving}>{p.save}</SubmitButton></div>
    </form>
  );
}
