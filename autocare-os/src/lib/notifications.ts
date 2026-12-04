import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { fmt, formatMoney } from "@/i18n/format";

export interface NotificationRow {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

/** Every notification type, in the order shown in the preferences. */
export const NOTIFICATION_TYPES = [
  "maintenance_due", "maintenance_overdue", "inspection_due", "insurance_expiring", "document_expiring",
  "driver_report", "repair_added", "expense_added", "invoice_added", "expense_spike", "payment_failed",
] as const;

/** Types the user muted for a channel (unknown values are ignored). */
export function mutedTypes(prefs: { email_off?: string[]; app_off?: string[] } | null | undefined, channel: "email" | "app"): string[] {
  const list = (channel === "email" ? prefs?.email_off : prefs?.app_off) ?? [];
  return list.filter((x) => (NOTIFICATION_TYPES as readonly string[]).includes(x));
}

/** Notifications are stored as type + raw values and rendered in the reader's language. */
export function renderNotification(n: NotificationRow, t: Dictionary, locale: Locale, currency: string): { heading: string; detail: string } {
  const types = t.notifications.types as Record<string, string>;
  const heading = types[n.type] ?? n.type;
  const kindLabel = (k: string | null) => (k ? (t.maintenanceKinds as Record<string, string>)[k] ?? k : "");
  switch (n.type) {
    case "maintenance_due":
    case "maintenance_overdue":
    case "inspection_due":
      return { heading, detail: `${n.title} · ${kindLabel(n.body)}` };
    case "document_expiring":
    case "insurance_expiring":
      return { heading, detail: n.title === n.body ? n.title : `${n.title} · ${n.body ?? ""}` };
    case "driver_report":
      return { heading, detail: `${n.title} · ${(t.driverForm.kinds as Record<string, string>)[n.body ?? ""] ?? n.body ?? ""}` };
    case "expense_spike": {
      const [current, avg] = (n.body ?? "").split("|").map(Number);
      return { heading, detail: fmt(t.notifications.spike, { current: formatMoney(current || 0, currency, locale), avg: formatMoney(avg || 0, currency, locale) }) };
    }
    case "expense_added": {
      const [amount, cur, category] = (n.body ?? "").split("|");
      return { heading, detail: `${n.title} · ${formatMoney(Number(amount) || 0, cur || currency, locale)} · ${(t.expenseCategories as Record<string, string>)[category] ?? category ?? ""}` };
    }
    case "invoice_added":
      return { heading, detail: n.title === n.body ? n.title : `${n.title} · ${n.body ?? ""}` };
    case "payment_failed":
      return { heading, detail: t.xBilling.paymentFailed };
    default:
      return { heading, detail: [n.title, n.body].filter(Boolean).join(" · ") };
  }
}
