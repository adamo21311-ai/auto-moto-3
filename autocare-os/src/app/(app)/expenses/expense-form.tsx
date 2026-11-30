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
import { EXPENSE_CATEGORY_VALUES } from "@/lib/validation";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;
export interface ExpenseDefaults { vehicle_id?: string | null; category?: string; amount?: number | null; spent_at?: string; description?: string | null }

export function ExpenseForm({ action, vehicles, defaults, cancelHref }: { action: Action; vehicles: Array<{ id: string; plate: string; label: string }>; defaults?: ExpenseDefaults; cancelHref: string }) {
  const { t } = useI18n();
  const e = t.expenses;
  const [state, formAction] = useActionState(action, {} as ActionState);
  const fe = state.fieldErrors ?? {};
  const v = (name: keyof ExpenseDefaults) => state.data?.[name] ?? (defaults?.[name] == null ? "" : String(defaults[name]));
  return (
    <form key={JSON.stringify(state.data ?? null)} action={formAction} className="flex flex-col gap-6" noValidate>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      <Card className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
        <Field label={e.fields.category} htmlFor="category" error={fe.category}>
          <Select id="category" name="category" defaultValue={v("category") || "fuel"}>
            {EXPENSE_CATEGORY_VALUES.map((c) => <option key={c} value={c}>{t.expenseCategories[c]}</option>)}
          </Select>
        </Field>
        <Field label={e.fields.vehicle} htmlFor="vehicle_id" error={fe.vehicle_id}>
          <Select id="vehicle_id" name="vehicle_id" defaultValue={v("vehicle_id")}>
            <option value="">{e.noVehicle}</option>
            {vehicles.map((x) => <option key={x.id} value={x.id}>{x.plate}{x.label ? ` — ${x.label}` : ""}</option>)}
          </Select>
        </Field>
        <Field label={e.fields.amount} htmlFor="amount" error={fe.amount}>
          <Input id="amount" name="amount" inputMode="decimal" defaultValue={v("amount")} required placeholder="0,00" />
        </Field>
        <Field label={e.fields.date} htmlFor="spent_at" error={fe.spent_at}>
          <Input id="spent_at" name="spent_at" type="date" defaultValue={v("spent_at") || new Date().toISOString().slice(0, 10)} required />
        </Field>
        <Field label={e.fields.description} htmlFor="description" error={fe.description} optional optionalLabel={t.common.optional} className="sm:col-span-2">
          <Textarea id="description" name="description" defaultValue={v("description")} maxLength={500} />
        </Field>
      </Card>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={cancelHref} className={buttonClass("secondary", "lg")}>{t.common.cancel}</Link>
        <SubmitButton size="lg" pendingLabel={t.common.saving}>{t.common.save}</SubmitButton>
      </div>
    </form>
  );
}
