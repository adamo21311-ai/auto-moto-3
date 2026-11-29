"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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
                radius={i === present.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />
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
          <Bar dataKey="total" fill={SINGLE_SERIES} radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false} />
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
          <Bar dataKey="count" fill="#12285a" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
