"use client";

import Link from "next/link";
import { useActionState } from "react";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import type { ActionState } from "@/lib/types";
import { MAINTENANCE_KINDS } from "@/lib/validation";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;
export interface MaintenanceDefaults {
  vehicle_id?: string | null;
  kind?: string | null;
  title?: string | null;
  description?: string | null;
  performed_at?: string | null;
  mileage?: number | null;
  cost?: number | null;
  garage_name?: string | null;
  next_due_date?: string | null;
  next_due_mileage?: number | null;
}

export function MaintenanceForm({
  action, vehicles, defaults, cancelHref, returnTo, invoiceDocumentId, hideInvoice, submitLabel, banner,
}: {
  action: Action;
  vehicles: Array<{ id: string; plate: string; label: string }>;
  defaults?: MaintenanceDefaults;
  cancelHref: string;
  returnTo?: string;
  invoiceDocumentId?: string;
  hideInvoice?: boolean;
  submitLabel?: string;
  banner?: React.ReactNode;
}) {
  const { t } = useI18n();
  const m = t.maintenance;
  const [state, formAction] = useActionState(action, {} as ActionState);
  const fe = state.fieldErrors ?? {};
  const v = (name: keyof MaintenanceDefaults) => state.data?.[name] ?? (defaults?.[name] == null ? "" : String(defaults[name]));
  const opt = { optional: true, optionalLabel: t.common.optional };

  return (
    <form key={JSON.stringify(state.data ?? null)} action={formAction} className="flex flex-col gap-6" noValidate>
      {banner}
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {returnTo ? <input type="hidden" name="return_to" value={returnTo} /> : null}
      {invoiceDocumentId ? <input type="hidden" name="invoice_document_id" value={invoiceDocumentId} /> : null}
      <Card className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
        <Field label={m.fields.vehicle} htmlFor="vehicle_id" error={fe.vehicle_id}>
          <Select id="vehicle_id" name="vehicle_id" defaultValue={v("vehicle_id")} required>
            <option value="">{m.selectVehicle}</option>
            {vehicles.map((x) => <option key={x.id} value={x.id}>{x.plate}{x.label ? ` — ${x.label}` : ""}</option>)}
          </Select>
        </Field>
        <Field label={m.fields.kind} htmlFor="kind" error={fe.kind}>
          <Select id="kind" name="kind" defaultValue={v("kind") || "service"}>
            {MAINTENANCE_KINDS.map((k) => <option key={k} value={k}>{t.maintenanceKinds[k]}</option>)}
          </Select>
        </Field>
        <Field label={m.fields.performedAt} htmlFor="performed_at" error={fe.performed_at}>
          <Input id="performed_at" name="performed_at" type="date" defaultValue={v("performed_at") || new Date().toISOString().slice(0, 10)} required />
        </Field>
        <Field label={m.fields.mileage} htmlFor="mileage" error={fe.mileage} {...opt}>
          <Input id="mileage" name="mileage" type="number" inputMode="numeric" min={0} defaultValue={v("mileage")} />
        </Field>
        <Field label={m.fields.garage} htmlFor="garage_name" error={fe.garage_name} {...opt}>
          <Input id="garage_name" name="garage_name" defaultValue={v("garage_name")} maxLength={120} />
        </Field>
        <Field label={m.fields.cost} htmlFor="cost" error={fe.cost} {...opt}>
          <Input id="cost" name="cost" inputMode="decimal" defaultValue={v("cost")} placeholder="0,00" />
        </Field>
        {!hideInvoice ? (
          <Field label={m.fields.invoice} htmlFor="invoice" hint={m.fields.invoiceHint} error={fe.invoice} {...opt}>
            <Input id="invoice" name="invoice" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="py-2 text-[13.5px]" />
          </Field>
        ) : <div />}
      </Card>
      <details open={!!(v("title") || v("description"))} className="group rounded-[var(--radius-card)] border border-line/80 bg-surface shadow-[var(--shadow-card)]">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 text-[15px] font-semibold text-ink sm:px-6">
          {t.simple.moreFields}
          <span className="text-[20px] text-mute transition-transform group-open:rotate-45" aria-hidden>+</span>
        </summary>
        <div className="grid gap-4 border-t border-line p-5 sm:p-6">
        <Field label={m.fields.title} htmlFor="title" error={fe.title} {...opt}>
            <Input id="title" name="title" defaultValue={v("title")} maxLength={120} />
          </Field>
        <Field label={m.fields.description} htmlFor="description" error={fe.description} {...opt}>
            <Textarea id="description" name="description" defaultValue={v("description")} maxLength={2000} />
          </Field>
        </div>
      </details>
      <Card className="p-5 sm:p-6">
        <h2 className="text-[15px] font-semibold text-ink">{m.nextDueSection}</h2>
        <p className="mt-1 text-[13px] text-mute">{m.nextDueHint}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label={m.fields.nextDueDate} htmlFor="next_due_date" error={fe.next_due_date} {...opt}>
            <Input id="next_due_date" name="next_due_date" type="date" defaultValue={v("next_due_date")} />
          </Field>
          <Field label={m.fields.nextDueMileage} htmlFor="next_due_mileage" error={fe.next_due_mileage} {...opt}>
            <Input id="next_due_mileage" name="next_due_mileage" type="number" inputMode="numeric" min={0} defaultValue={v("next_due_mileage")} />
          </Field>
        </div>
      </Card>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={cancelHref} className={buttonClass("secondary", "lg")}>{t.common.cancel}</Link>
        <SubmitButton size="lg" pendingLabel={t.common.saving}>{submitLabel ?? t.common.save}</SubmitButton>
      </div>
    </form>
  );
}
