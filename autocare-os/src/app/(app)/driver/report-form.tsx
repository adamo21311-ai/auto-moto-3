"use client";

import { AlertTriangle, CircleAlert, Gauge } from "lucide-react";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import type { ActionState } from "@/lib/types";
import { submitAppDriverReport } from "./actions";

const KINDS = [
  { value: "problem", Icon: CircleAlert },
  { value: "mileage", Icon: Gauge },
  { value: "incident", Icon: AlertTriangle },
] as const;

export function AppDriverReportForm({ vehicles, initialVehicle }: { vehicles: Array<{ id: string; plate: string; label: string }>; initialVehicle?: string }) {
  const { t } = useI18n();
  const d = t.driverForm;
  const s = t.xDriverSpace;
  const [state, action] = useActionState(submitAppDriverReport, {} as ActionState);
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>((state.data?.kind as "problem") ?? "problem");
  const fe = state.fieldErrors ?? {};
  return (
    <form key={state.ok ? "sent" : JSON.stringify(state.data ?? null)} action={action} className="flex flex-col gap-4" noValidate>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {state.ok ? <Notice tone="success">{state.message}</Notice> : null}
      {vehicles.length > 1 ? (
        <Field label={s.vehicle} htmlFor="vehicle_id">
          <Select id="vehicle_id" name="vehicle_id" defaultValue={state.data?.vehicle_id ?? initialVehicle ?? vehicles[0].id}>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}{v.label ? ` — ${v.label}` : ""}</option>)}
          </Select>
        </Field>
      ) : <input type="hidden" name="vehicle_id" value={vehicles[0].id} />}
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold text-ink-soft">{s.kind}</legend>
        <div className="grid grid-cols-3 gap-2">
          {KINDS.map(({ value, Icon }) => (
            <label key={value} className={cn("press flex cursor-pointer flex-col items-center gap-1.5 rounded-[14px] border px-2 py-3 text-center text-[13.5px] font-semibold transition-colors",
              kind === value ? "border-electric-600 bg-electric-50 text-electric-700" : "border-line-strong text-ink-soft")}>
              <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="sr-only" />
              <Icon className="h-5 w-5" aria-hidden />{d.kinds[value]}
            </label>
          ))}
        </div>
      </fieldset>
      {kind === "mileage" ? null : (
        <Field label={s.description} htmlFor="description" error={fe.description}>
          <Textarea id="description" name="description" maxLength={4000} placeholder={s.descriptionPlaceholder} defaultValue={state.data?.description} />
        </Field>
      )}
      <Field label={s.mileage} htmlFor="mileage" error={fe.mileage} optional={kind !== "mileage"} optionalLabel={t.common.optional}>
        <Input id="mileage" name="mileage" type="number" inputMode="numeric" min={0} defaultValue={state.data?.mileage} />
      </Field>
      {kind === "mileage" ? null : (
        <Field label={s.photos} htmlFor="photos" error={fe.photos}>
          <Input id="photos" name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp" capture="environment" className="py-2 text-[13.5px]" />
        </Field>
      )}
      <SubmitButton size="lg" pendingLabel={t.common.saving}>{s.send}</SubmitButton>
    </form>
  );
}
