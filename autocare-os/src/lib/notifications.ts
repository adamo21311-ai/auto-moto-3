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

/** Notifications are stored as type + raw values and rendered in the reader's language. */
export function renderNotification(n: NotificationRow, t: Dictionary, locale: Locale, currency: string): { heading: string; detail: string } {
  const types = t.notifications.types as Record<string, string>;
  const heading = types[n.type] ?? n.type;
  const kindLabel = (k: string | null) => (k ? (t.maintenanceKinds as Record<string, string>)[k] ?? k : "");
  switch (n.type) {
    case "maintenance_due":
    case "inspection_due":
      return { heading, detail: `${n.title} · ${kindLabel(n.body)}` };
    case "document_expiring":
      return { heading, detail: n.title === n.body ? n.title : `${n.title} · ${n.body ?? ""}` };
    case "driver_report":
      return { heading, detail: `${n.title} · ${(t.driverForm.kinds as Record<string, string>)[n.body ?? ""] ?? n.body ?? ""}` };
    case "expense_spike": {
      const [current, avg] = (n.body ?? "").split("|").map(Number);
      return { heading, detail: fmt(t.notifications.spike, { current: formatMoney(current || 0, currency, locale), avg: formatMoney(avg || 0, currency, locale) }) };
    }
    default:
      return { heading, detail: [n.title, n.body].filter(Boolean).join(" · ") };
  }
}
