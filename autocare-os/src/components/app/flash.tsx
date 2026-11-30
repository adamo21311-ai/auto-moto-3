import { Notice } from "@/components/ui/feedback";
import type { Dictionary } from "@/i18n/dictionaries";

/** Success message after a redirecting server action (?saved=<key>). */
export function Flash({ saved, t }: { saved?: string; t: Dictionary }) {
  const messages: Record<string, string> = {
    maintenance_created: t.maintenance.created,
    maintenance_updated: t.maintenance.updated,
    maintenance_deleted: t.maintenance.deleted,
    expense_created: t.expenses.created,
    expense_updated: t.expenses.updated,
    expense_deleted: t.expenses.deleted,
    document_uploaded: t.documents.uploaded,
    document_deleted: t.documents.deleted,
    driver_created: t.drivers.created,
    driver_updated: t.drivers.updated,
    driver_deleted: t.drivers.deleted,
    invoice_saved: t.assistant.invoice.saved,
    checkout_success: t.stripe.success,
    checkout_canceled: t.stripe.canceled,
  };
  const msg = saved ? messages[saved] : undefined;
  if (!msg) return null;
  return <Notice tone={saved === "checkout_canceled" ? "warning" : "success"} className="mb-4">{msg}</Notice>;
}
