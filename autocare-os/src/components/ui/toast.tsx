"use client";

import { CheckCircle2, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";
import { fireConfetti } from "@/lib/confetti";

/** Slides in at the top right after an action, then fades away. */
export function Toast({ message, tone = "success", celebrate }: { message: string; tone?: "success" | "warning"; celebrate?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (celebrate) fireConfetti();
    const timer = setTimeout(() => setOpen(false), 6000);
    return () => clearTimeout(timer);
  }, [celebrate]);
  if (!open) return null;
  const Icon = tone === "success" ? CheckCircle2 : TriangleAlert;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 top-4 z-[60] flex justify-end sm:inset-x-auto sm:end-6 sm:top-6">
      <div className={cn("pointer-events-auto flex max-w-[420px] items-start gap-3 rounded-[14px] border bg-surface px-4 py-3 shadow-[var(--shadow-pop)] animate-[slide-in-right_0.3s_cubic-bezier(0.2,0.7,0.2,1)_both]",
        tone === "success" ? "border-success-100" : "border-warning-100")}>
        <span className={cn("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full", tone === "success" ? "bg-success-100 text-success-700" : "bg-warning-100 text-warning-700")}>
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <p className="flex-1 pt-1 text-[14px] font-medium text-ink">{message}</p>
        <button type="button" onClick={() => setOpen(false)} className="rounded-[8px] p-1 text-mute hover:bg-canvas hover:text-ink" aria-label={t.ui.close}>
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
