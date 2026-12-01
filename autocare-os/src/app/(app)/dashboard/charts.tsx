"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { formatMoney, formatNumber } from "@/i18n/format";
import { CATEGORY_COLORS, EXPENSE_CATEGORIES, SINGLE_SERIES, type ExpenseCategory } from "@/lib/chart-colors";

const AXIS = { fontSize: 12, fill: "#667085" };

function TooltipBox({ title, rows }: { title: string; rows: Array<{ color?: string; label: string; value: string }> }) {
  return (
    <div className="min-w-[160px] rounded-[10px] border border-line bg-surface px-3 py-2 text-[12.5px] shadow-[var(--shadow-pop)]">
      <p className="mb-1 font-semibold text-ink">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center justify-between gap-4 text-ink-soft">
          <span className="flex items-center gap-1.5">
            {r.color ? <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: r.color }} /> : null}
            {r.label}
          </span>
          <span className="tnum font-semibold text-ink">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

export type MonthlyRow = { month: string; label: string } & Partial<Record<ExpenseCategory, number>>;

export function MonthlyExpensesChart({ data, currency, categoryLabels }: { data: MonthlyRow[]; currency: string; categoryLabels: Record<ExpenseCategory, string> }) {
  const { locale } = useI18n();
  const present = EXPENSE_CATEGORIES.filter((c) => data.some((d) => (d[c] ?? 0) > 0));
  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-ink-soft" aria-label="Legend">
        {present.map((c) => (
          <li key={c} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: CATEGORY_COLORS[c] }} />
            {categoryLabels[c]}
          </li>
        ))}
      </ul>
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="#eef1f5" />
            <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: "#e3e7ee" }} interval="preserveStartEnd" />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} width={64} tickFormatter={(v: number) => formatMoney(v, currency, locale)} />
            <Tooltip
              cursor={{ fill: "rgba(10,26,63,0.04)" }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <TooltipBox
                    title={String(label)}
                    rows={[...payload].reverse().filter((p) => Number(p.value) > 0).map((p) => ({
                      color: String(p.color),
                      label: categoryLabels[p.dataKey as ExpenseCategory],
                      value: formatMoney(Number(p.value), currency, locale),
                    }))}
                  />
                ) : null
              }
            />
            {present.map((c, i) => (
              <Bar key={c} dataKey={c} stackId="s" fill={CATEGORY_COLORS[c]} stroke="#ffffff" strokeWidth={2}
                radius={i === present.length - 1 ? [4, 4, 0, 0] : 0} animationDuration={700} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function CostPerVehicleChart({ data, currency }: { data: Array<{ plate: string; label: string; total: number }>; currency: string }) {
  const { locale } = useI18n();
  return (
    <div style={{ height: Math.max(120, data.length * 40 + 24) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={8}>
          <CartesianGrid horizontal={false} stroke="#eef1f5" />
          <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v: number) => formatMoney(v, currency, locale)} />
          <YAxis type="category" dataKey="plate" tick={{ ...AXIS, fill: "#0d1526", fontWeight: 600 }} tickLine={false} axisLine={false} width={96} />
          <Tooltip
            cursor={{ fill: "rgba(10,26,63,0.04)" }}
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as { plate: string; label: string; total: number } | undefined;
              return active && row ? <TooltipBox title={row.plate} rows={[{ label: row.label || "—", value: formatMoney(row.total, currency, locale) }]} /> : null;
            }}
          />
          <Bar dataKey="total" fill={SINGLE_SERIES} radius={[0, 4, 4, 0]} maxBarSize={22} animationDuration={700} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RepairsChart({ data, seriesLabel }: { data: Array<{ label: string; count: number }>; seriesLabel: string }) {
  const { locale } = useI18n();
  return (
    <div className="h-[200px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap="30%">
          <CartesianGrid vertical={false} stroke="#eef1f5" />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: "#e3e7ee" }} interval="preserveStartEnd" />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={32} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: "rgba(10,26,63,0.04)" }}
            content={({ active, payload, label }) =>
              active && payload?.length ? <TooltipBox title={String(label)} rows={[{ label: seriesLabel, value: formatNumber(Number(payload[0].value), locale) }]} /> : null
            }
          />
          <Bar dataKey="count" fill="#12285a" radius={[4, 4, 0, 0]} maxBarSize={28} animationDuration={700} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

type View = "monthly" | "breakdown" | "perVehicle" | "repairs";

/** One card, four views: a single place to explore spending instead of four separate charts. */
export function ExpenseAnalysis({
  monthly, breakdown, perVehicle, repairs, currency, categoryLabels, labels, empty,
}: {
  monthly: MonthlyRow[];
  breakdown: Array<{ category: ExpenseCategory; total: number; pct: number }>;
  perVehicle: Array<{ plate: string; label: string; total: number }>;
  repairs: Array<{ label: string; count: number }>;
  currency: string;
  categoryLabels: Record<ExpenseCategory, string>;
  labels: { title: string; views: Record<View, string>; repairsSeries: string };
  empty: string;
}) {
  const { locale } = useI18n();
  const [view, setView] = useState<View>("monthly");
  const has = { monthly: monthly.some((m) => EXPENSE_CATEGORIES.some((c) => (m[c] ?? 0) > 0)), breakdown: breakdown.length > 0, perVehicle: perVehicle.length > 0, repairs: repairs.some((r) => r.count > 0) };
  return (
    <div className="rounded-[var(--radius-card)] border border-line/80 bg-surface shadow-[var(--shadow-card)]">
      <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-[16px] font-semibold text-ink">{labels.title}</h2>
        <div className="inline-flex flex-wrap gap-1 rounded-[12px] bg-canvas p-1" role="tablist">
          {(Object.keys(labels.views) as View[]).map((v) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
              className={`press rounded-[9px] px-3 py-1.5 text-[13px] font-semibold transition-all ${view === v ? "bg-surface text-electric-700 shadow-sm" : "text-mute hover:text-ink"}`}>
              {labels.views[v]}
            </button>
          ))}
        </div>
      </div>
      <div key={view} className="animate-page p-5">
        {!has[view] ? <p className="py-16 text-center text-[14px] text-mute">{empty}</p>
          : view === "monthly" ? <MonthlyExpensesChart data={monthly} currency={currency} categoryLabels={categoryLabels} />
          : view === "perVehicle" ? <CostPerVehicleChart data={perVehicle} currency={currency} />
          : view === "repairs" ? <RepairsChart data={repairs} seriesLabel={labels.repairsSeries} />
          : (
            <ul className="flex flex-col gap-4 py-1">
              {breakdown.map((b, i) => (
                <li key={b.category}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-[14px]">
                    <span className="flex items-center gap-2 text-ink-soft"><span className="h-3 w-3 rounded-[4px]" style={{ background: CATEGORY_COLORS[b.category] }} />{categoryLabels[b.category]}</span>
                    <span className="tnum font-semibold text-ink">{formatMoney(b.total, currency, locale)} <span className="font-normal text-mute">· {b.pct} %</span></span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-canvas">
                    <div className="h-full origin-left rounded-full animate-[grow_0.8s_cubic-bezier(0.2,0.7,0.2,1)_both]" style={{ width: `${Math.max(b.pct, 2)}%`, background: CATEGORY_COLORS[b.category], animationDelay: `${i * 60}ms` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
      </div>
    </div>
  );
}
