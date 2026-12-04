import { Check } from "lucide-react";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { fmt, formatMoney } from "@/i18n/format";
import { cn } from "@/lib/cn";
import type { Plan } from "@/lib/types";

/** Plan grid rendered from the `plans` table — the same values the database uses to enforce quotas. */
export function PlanCards({ plans, t, locale, currentPlanId, footer, interval = "month" }: { plans: Plan[]; t: Dictionary; locale: Locale; currentPlanId?: string; footer?: (plan: Plan) => React.ReactNode; interval?: "month" | "year" }) {
  const highlighted = "pro";
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {plans.map((p) => {
        const featured = p.id === highlighted;
        const current = p.id === currentPlanId;
        return (
          <div key={p.id} className={cn("relative flex flex-col rounded-[16px] border bg-surface p-6", featured ? "border-electric-600 shadow-[0_0_0_1px_var(--color-electric-600)]" : "border-line")}>
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold uppercase tracking-wide text-navy-900">{p.name}</h3>
              {current ? <span className="rounded-full bg-electric-50 px-2.5 py-0.5 text-[12px] font-semibold text-electric-700">{t.billing.current}</span> : null}
            </div>
            {interval === "year" && p.price_yearly_cents ? (
              <>
                <p className="mt-3">
                  <span className="tnum text-[36px] font-bold tracking-tight text-navy-900">{formatMoney(p.price_yearly_cents / 100, p.currency, locale)}</span>
                  <span className="text-[14px] text-mute">{t.xBilling.perYear}</span>
                </p>
                <p className="tnum text-[13px] font-medium text-success-700">{fmt(t.xBilling.perMonthEquivalent, { amount: formatMoney(p.price_yearly_cents / 1200, p.currency, locale, 2) })} · {t.xBilling.yearlySave}</p>
              </>
            ) : (
              <p className="mt-3">
                <span className="tnum text-[36px] font-bold tracking-tight text-navy-900">{formatMoney(p.price_cents / 100, p.currency, locale)}</span>
                <span className="text-[14px] text-mute">{t.billing.perMonth}</span>
              </p>
            )}
            <p className="mt-1 text-[14px] font-semibold text-ink-soft">{fmt(t.billing.upToVehicles, { count: p.vehicle_limit })}</p>
            <ul className="mt-5 flex flex-1 flex-col gap-2.5 text-[14px] text-ink-soft">
              {p.features.map((f) => (
                <li key={f} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-600" aria-hidden />
                  {(t.billing.features as Record<string, string>)[f] ?? f}
                </li>
              ))}
            </ul>
            {footer ? <div className="mt-6">{footer(p)}</div> : null}
          </div>
        );
      })}
    </div>
  );
}
