"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import { Field, Input, Select } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import type { ActionState } from "@/lib/types";
import { DOCUMENT_TYPE_VALUES } from "@/lib/validation";
import { uploadDocument } from "./actions";

export function UploadForm({ vehicles, vehicleId, returnTo }: { vehicles: Array<{ id: string; plate: string; label: string }>; vehicleId?: string; returnTo?: string }) {
  const { t } = useI18n();
  const d = t.documents;
  const [state, action] = useActionState(uploadDocument, {} as ActionState);
  const fe = state.fieldErrors ?? {};
  const v = (k: string, fallback = "") => state.data?.[k] ?? fallback;
  const opt = { optional: true, optionalLabel: t.common.optional };
  return (
    <form key={JSON.stringify(state.data ?? null)} action={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      {state.error ? <Notice tone="danger" className="sm:col-span-2">{state.error}</Notice> : null}
      {returnTo ? <input type="hidden" name="return_to" value={returnTo} /> : null}
      <Field label={d.fields.file} htmlFor="file" hint={d.fields.fileHint} error={fe.file} className="sm:col-span-2">
        <Input id="file" name="file" type="file" required accept="application/pdf,image/jpeg,image/png,image/webp" className="py-2 text-[13.5px]" />
      </Field>
      <Field label={d.fields.title} htmlFor="doc-title" error={fe.title}>
        <Input id="doc-title" name="title" required maxLength={200} defaultValue={v("title")} />
      </Field>
      <Field label={d.fields.type} htmlFor="doc-type" error={fe.type}>
        <Select id="doc-type" name="type" defaultValue={v("type", "insurance")}>
          {DOCUMENT_TYPE_VALUES.map((x) => <option key={x} value={x}>{d.types[x]}</option>)}
        </Select>
      </Field>
      <Field label={d.fields.vehicle} htmlFor="doc-vehicle" error={fe.vehicle_id}>
        <Select id="doc-vehicle" name="vehicle_id" defaultValue={v("vehicle_id", vehicleId ?? "")}>
          <option value="">{d.general}</option>
          {vehicles.map((x) => <option key={x.id} value={x.id}>{x.plate}{x.label ? ` — ${x.label}` : ""}</option>)}
        </Select>
      </Field>
      <Field label={d.fields.issuedAt} htmlFor="issued_at" error={fe.issued_at} {...opt}>
        <Input id="issued_at" name="issued_at" type="date" defaultValue={v("issued_at")} />
      </Field>
      <Field label={d.fields.expiresAt} htmlFor="expires_at" error={fe.expires_at} {...opt}>
        <Input id="expires_at" name="expires_at" type="date" defaultValue={v("expires_at")} />
      </Field>
      <div className="flex items-end sm:justify-end"><SubmitButton pendingLabel={t.common.saving}>{d.upload}</SubmitButton></div>
    </form>
  );
}
