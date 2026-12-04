"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/cn";

const KEY = "ac_tour_done";
export const openTour = () => window.dispatchEvent(new Event("ac:tour"));

/** Three-slide welcome shown once, so nobody lands in the app without knowing where things are. */
export function WelcomeTour() {
  const { t } = useI18n();
  const slides = t.simple.tour.slides;
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => {
    try { if (!localStorage.getItem(KEY)) setOpen(true); } catch { /* storage unavailable: do not show */ }
    const show = () => { setI(0); setOpen(true); };
    window.addEventListener("ac:tour", show);
    return () => window.removeEventListener("ac:tour", show);
  }, []);
  const close = () => {
    setOpen(false);
    try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ }
  };
  if (!open) return null;
  const last = i === slides.length - 1;
  const s = slides[i];
  return (
    <div className="fixed inset-0 z-[75] flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label={s.title}>
      <div className="absolute inset-0 bg-navy-950/60 backdrop-blur-sm animate-[fade-in_0.2s_ease-out]" />
      <div className="animate-pop relative w-full max-w-[420px] overflow-hidden rounded-[28px] bg-surface shadow-[var(--shadow-pop)]">
        <div className="relative flex h-44 items-center justify-center overflow-hidden bg-[linear-gradient(135deg,#1f5cff,#8b3df0)]">
          <div className="pointer-events-none absolute -start-10 -top-10 h-40 w-40 rounded-full bg-white/15 blur-2xl float" aria-hidden />
          <span key={i} className="animate-pop text-[76px] drop-shadow-lg" aria-hidden>{s.emoji}</span>
        </div>
        <div key={`t${i}`} className="animate-page p-6 text-center">
          <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-electric-600">{i + 1} / {slides.length}</p>
          <h2 className="mt-2 text-[24px] font-bold text-navy-900">{s.title}</h2>
          <p className="mx-auto mt-2 max-w-[32ch] text-[15px] leading-relaxed text-ink-soft">{s.body}</p>
        </div>
        <div className="flex items-center justify-between gap-3 px-6 pb-6">
          <button type="button" onClick={close} className="text-[14px] font-semibold text-mute hover:text-ink">{t.simple.tour.skip}</button>
          <div className="flex gap-1.5" aria-hidden>
            {slides.map((_, k) => <span key={k} className={cn("h-2 rounded-full transition-all duration-300", k === i ? "w-6 bg-brand" : "w-2 bg-line-strong")} />)}
          </div>
          <Button onClick={() => (last ? close() : setI(i + 1))}>{last ? t.simple.tour.start : t.simple.tour.next}</Button>
        </div>
      </div>
    </div>
  );
}
