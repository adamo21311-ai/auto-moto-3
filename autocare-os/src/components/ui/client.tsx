"use client";

import { Check, Copy } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { useI18n } from "@/i18n/client";
import { Button } from "./button";
import { Spinner } from "./feedback";

type ButtonProps = React.ComponentProps<typeof Button>;

/** Submit button that shows a pending state while its form's server action runs. */
export function SubmitButton({ children, pendingLabel, ...props }: ButtonProps & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} aria-busy={pending} {...props}>
      {pending ? <Spinner /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </Button>
  );
}

/** Button that asks for confirmation in a modal dialog, then runs a server action. */
export function ConfirmAction({
  action,
  label,
  message,
  confirmLabel,
  variant = "secondary",
  confirmVariant = "danger",
  size = "md",
  icon,
  requireText,
  requireTextLabel,
}: {
  action: () => Promise<unknown>;
  label: string;
  message: string;
  confirmLabel?: string;
  variant?: ButtonProps["variant"];
  confirmVariant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  icon?: React.ReactNode;
  requireText?: string;
  requireTextLabel?: string;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const blocked = requireText !== undefined && typed.trim() !== requireText;

  return (
    <>
      <Button variant={variant} size={size} onClick={() => { setError(null); ref.current?.showModal(); }}>
        {icon}
        {label}
      </Button>
      <dialog ref={ref} className="m-auto w-[min(440px,calc(100vw-32px))] rounded-[16px] border border-line bg-surface p-0 shadow-[var(--shadow-pop)]">
        <div className="p-6">
          <p className="text-[16px] font-semibold text-ink">{label}</p>
          <p className="mt-2 text-[14px] text-ink-soft">{message}</p>
          {requireText !== undefined ? (
            <label className="mt-4 block text-[13px] font-semibold text-ink-soft">
              {requireTextLabel}
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-[10px] border border-line-strong px-3 text-[15px] font-normal"
                autoComplete="off"
              />
            </label>
          ) : null}
          {error ? <p role="alert" className="mt-3 rounded-[10px] bg-danger-100 px-3 py-2 text-[13.5px] text-danger-700">{error}</p> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-line bg-canvas px-6 py-4">
          <Button variant="secondary" onClick={() => ref.current?.close()} disabled={pending}>
            {t.common.cancel}
          </Button>
          <Button
            variant={confirmVariant}
            disabled={pending || blocked}
            onClick={() =>
              start(async () => {
                const result = (await action()) as { error?: string } | undefined;
                if (result?.error) setError(result.error);
                else ref.current?.close();
              })
            }
          >
            {pending ? <Spinner /> : null}
            {confirmLabel ?? t.common.confirm}
          </Button>
        </div>
      </dialog>
    </>
  );
}

export function CopyField({ value }: { value: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <input readOnly value={value} onFocus={(e) => e.currentTarget.select()} className="h-10 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-surface px-3 font-mono text-[12.5px]" />
      <Button
        size="sm"
        variant="secondary"
        className="h-10"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            /* clipboard unavailable: the field stays selectable */
          }
        }}
      >
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {copied ? t.common.copied : t.common.copy}
      </Button>
    </div>
  );
}
