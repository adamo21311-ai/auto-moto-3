"use client";

import { CircleHelp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";

/** Small "?" button that explains a notion in plain words. */
export function InfoTip({ text, className, tone = "light" }: { text: string; className?: string; tone?: "light" | "dark" }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <span ref={box} className={cn("relative inline-flex align-middle", className)}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={t.simple.helpOpen}
        className={cn("press inline-flex h-6 w-6 items-center justify-center rounded-full transition-colors",
          tone === "dark" ? "text-white/60 hover:bg-white/10 hover:text-white" : "text-mute hover:bg-electric-50 hover:text-electric-600")}>
        <CircleHelp className="h-4 w-4" aria-hidden />
      </button>
      {open ? (
        <span role="tooltip" className="animate-pop absolute start-1/2 top-8 z-40 w-[min(280px,80vw)] -translate-x-1/2 rounded-[14px] border border-line bg-surface p-3.5 text-start text-[13.5px] font-normal normal-case leading-relaxed tracking-normal text-ink-soft shadow-[var(--shadow-pop)] rtl:translate-x-1/2">
          {text}
        </span>
      ) : null}
    </span>
  );
}
