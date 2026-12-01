"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { formatMoney, formatNumber } from "@/i18n/format";

/** Animated number (ease-out over ~0.9 s). Renders the final value for screen readers and without JS. */
export function CountUp({ value, currency }: { value: number; currency?: string }) {
  const { locale } = useI18n();
  const [shown, setShown] = useState(value);
  const started = useRef(false);
  useEffect(() => {
    if (started.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    started.current = true;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 900);
      setShown(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    setShown(0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  const fmt = (n: number) => (currency ? formatMoney(n, currency, locale) : formatNumber(Math.round(n), locale));
  return (
    <span className="tnum">
      <span aria-hidden>{fmt(shown)}</span>
      <span className="sr-only">{fmt(value)}</span>
    </span>
  );
}
