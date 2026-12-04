import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { requirePlatformAdmin } from "@/lib/platform-admin";

export const dynamic = "force-dynamic";

export default async function AdminErrors() {
  const { admin } = await requirePlatformAdmin();
  const { t, locale } = await getI18n();
  if (!admin) return null;
  const a = t.xAdmin;
  const { data } = await admin.from("error_logs").select("id, created_at, source, message, path, digest, organization_id").order("id", { ascending: false }).limit(200);
  const dt = new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-GB", { dateStyle: "short", timeStyle: "medium" });
  return (
    <div>
      <h1 className="text-[26px] font-bold tracking-tight text-ink">{a.nav.errors}</h1>
      {!(data ?? []).length ? <EmptyState className="mt-5" title={a.noErrors} /> : (
        <Card className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="border-b border-line text-mute">
              <tr><th className="p-3">{a.errorCols.date}</th><th className="p-3">{a.errorCols.source}</th><th className="p-3">{a.errorCols.message}</th><th className="p-3">{a.errorCols.path}</th></tr>
            </thead>
            <tbody>
              {(data ?? []).map((e) => (
                <tr key={e.id} className="border-b border-line align-top last:border-0">
                  <td className="tnum whitespace-nowrap p-3 text-mute">{dt.format(new Date(e.created_at))}</td>
                  <td className="p-3 font-mono text-[12px]">{e.source}</td>
                  <td className="p-3 text-ink">{e.message}{e.digest ? <span className="block text-[11.5px] text-mute">digest {e.digest}</span> : null}</td>
                  <td className="p-3 font-mono text-[12px] text-mute">{e.path ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
