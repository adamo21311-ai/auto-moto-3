"use client";

import { Camera } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import { FUEL_TYPES, VEHICLE_STATUSES, type ActionState, type Vehicle } from "@/lib/types";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

export function VehicleForm({ action, vehicle, photoUrl, cancelHref, scanId, drivers, driversEnabled }: { action: Action; vehicle?: Partial<Vehicle>; photoUrl?: string | null; cancelHref: string; scanId?: string; drivers?: Array<{ id: string; full_name: string }>; driversEnabled?: boolean }) {
  const { t } = useI18n();
  const f = t.vehicles.fields;
  const [state, formAction] = useActionState(action, {} as ActionState);
  const [preview, setPreview] = useState<string | null>(photoUrl ?? null);
  const fe = state.fieldErrors ?? {};
  const EXTRA = ["vin", "version", "engine", "power_hp", "first_registration_date", "purchase_date", "color", "owner_name", "notes"];
  // Optional fields stay folded unless the vehicle already uses them or one of them has an error.
  const hasExtra = EXTRA.some((k) => { const val = (vehicle as Record<string, unknown> | undefined)?.[k]; return val != null && val !== ""; }) || EXTRA.some((k) => k in fe);

  // After a failed submit, re-show what the user typed (React resets uncontrolled forms after an action).
  const v = (name: keyof Vehicle | string): string => {
    if (state.data && name in state.data) return state.data[name as string];
    const raw = vehicle?.[name as keyof Vehicle];
    return raw == null ? "" : String(raw);
  };
  const text = (name: string, label: string, opts: { type?: string; required?: boolean; placeholder?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"]; className?: string; autoComplete?: string } = {}) => (
    <Field label={label} htmlFor={name} error={fe[name]} optional={!opts.required} optionalLabel={t.common.optional} className={opts.className}>
      <Input id={name} name={name} type={opts.type ?? "text"} defaultValue={v(name)} required={opts.required} placeholder={opts.placeholder}
        inputMode={opts.inputMode} autoComplete={opts.autoComplete ?? "off"} aria-invalid={!!fe[name]} aria-describedby={fe[name] ? `${name}-error` : undefined} />
    </Field>
  );

  return (
    <form key={JSON.stringify(state.data ?? null)} action={formAction} className="flex flex-col gap-6" noValidate>
      {state.error ? <Notice tone="danger">{state.error}</Notice> : null}
      {scanId ? <><input type="hidden" name="scan_id" value={scanId} /><Notice tone="info">{t.autoscan.fromScan}</Notice></> : null}

      <Card className="p-5 sm:p-6">
        <div className="grid gap-5 md:grid-cols-[200px_minmax(0,1fr)]">
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-ink-soft">{f.photo}</p>
            <label htmlFor="photo" className="flex aspect-[4/3] cursor-pointer items-center justify-center overflow-hidden rounded-[12px] border border-dashed border-line-strong bg-canvas text-mute hover:border-electric-600">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="" className="h-full w-full object-cover" />
              ) : (
                <Camera className="h-7 w-7" aria-hidden />
              )}
            </label>
            <input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                setPreview(file ? URL.createObjectURL(file) : photoUrl ?? null);
              }} />
            {fe.photo ? <p className="mt-1.5 text-[13px] text-danger-700">{fe.photo}</p> : <p className="mt-1.5 text-[12px] text-mute">{f.photoHint}</p>}
            {vehicle?.photo_path ? (
              <label className="mt-2 flex items-center gap-2 text-[13px] text-ink-soft">
                <input type="checkbox" name="remove_photo" className="accent-[var(--color-danger-600)]" onChange={(e) => setPreview(e.target.checked ? null : photoUrl ?? null)} />
                {f.removePhoto}
              </label>
            ) : null}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={f.plate} htmlFor="plate" error={fe.plate}>
              <Input id="plate" name="plate" required defaultValue={v("plate")} placeholder="AB-123-CD" autoCapitalize="characters" autoComplete="off"
                className="font-[family-name:var(--font-plate)] text-[16px] font-bold uppercase tracking-wider" aria-invalid={!!fe.plate} />
            </Field>
            {text("brand", f.brand)}
            {text("model", f.model)}
            {text("year", f.year, { type: "number", inputMode: "numeric" })}
            <Field label={f.fuel} htmlFor="fuel" error={fe.fuel} optional optionalLabel={t.common.optional}>
              <Select id="fuel" name="fuel" defaultValue={v("fuel")}>
                <option value="">{t.common.notSet}</option>
                {FUEL_TYPES.map((x) => <option key={x} value={x}>{t.vehicles.fuels[x]}</option>)}
              </Select>
            </Field>
            {text("mileage", f.mileage, { type: "number", inputMode: "numeric" })}
            <Field label={f.status} htmlFor="status" error={fe.status}>
              <Select id="status" name="status" defaultValue={v("status") && v("status") !== "archived" ? v("status") : "active"}>
                {VEHICLE_STATUSES.map((x) => <option key={x} value={x}>{t.vehicles.statuses[x]}</option>)}
              </Select>
            </Field>
            <Field label={f.driver} htmlFor="driver_id" error={fe.driver_id} optional optionalLabel={t.common.optional}>
              <Select id="driver_id" name="driver_id" defaultValue={v("driver_id")} disabled={!driversEnabled}>
                <option value="">{drivers?.length ? t.common.none : t.vehicles.noDrivers}</option>
                {(drivers ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
              </Select>
            </Field>
          </div>
        </div>
      </Card>

      <details open={hasExtra} className="group rounded-[var(--radius-card)] border border-line/80 bg-surface shadow-[var(--shadow-card)]">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 text-[15px] font-semibold text-ink sm:px-6">
          {t.simple.moreFields}
          <span className="text-[20px] text-mute transition-transform group-open:rotate-45" aria-hidden>+</span>
        </summary>
        <div className="grid gap-4 border-t border-line p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
          {text("vin", f.vin, { placeholder: "VF1…" })}
          {text("version", f.version)}
          {text("engine", f.engine, { placeholder: "1.5 dCi 115" })}
          {text("power_hp", f.power, { type: "number", inputMode: "numeric" })}
          {text("first_registration_date", f.firstRegistration, { type: "date" })}
          {text("purchase_date", f.purchaseDate, { type: "date" })}
          {text("color", f.color)}
          {text("owner_name", f.owner, { className: "sm:col-span-2 lg:col-span-2" })}
          <Field label={f.notes} htmlFor="notes" error={fe.notes} optional optionalLabel={t.common.optional} className="sm:col-span-2 lg:col-span-3">
            <Textarea id="notes" name="notes" defaultValue={v("notes")} maxLength={2000} />
          </Field>
        </div>
      </details>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={cancelHref} className={buttonClass("secondary", "lg")}>{t.common.cancel}</Link>
        <SubmitButton size="lg" pendingLabel={t.common.saving}>{t.common.save}</SubmitButton>
      </div>
    </form>
  );
}
