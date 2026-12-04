import { SubNav } from "@/components/app/sub-nav";
import { FileText, Search } from "lucide-react";
import { DocumentList, type DocumentRow } from "@/components/app/document-list";
import { Flash } from "@/components/app/flash";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/form";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { DOCUMENT_BUCKET } from "@/lib/files";
import { vehicleOptions } from "@/lib/fleet";
import { signedUrls } from "@/lib/storage";
import { can } from "@/lib/types";
import { DOCUMENT_TYPE_VALUES } from "@/lib/validation";
import { UploadForm } from "./upload-form";

export async function generateMetadata() {
  return { title: (await getI18n()).t.documents.title };
}

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ q?: string; type?: string; vehicle?: string; expiring?: string; saved?: string }> }) {
  const sp = await searchParams;
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  const d = t.documents;
  const vehicles = await vehicleOptions(ctx);
  const type = (DOCUMENT_TYPE_VALUES as readonly string[]).includes(sp.type ?? "") ? sp.type! : null;
  const vehicleId = sp.vehicle === "general" ? "general" : vehicles.some((v) => v.id === sp.vehicle) ? sp.vehicle! : null;
  const q = (sp.q ?? "").replace(/[%,()*\\:"']/g, " ").trim().slice(0, 80);
  const isUuid = /^[0-9a-f-]{36}$/.test(q);

  let query = ctx.supabase
    .from("vehicle_documents")
    .select("id, title, type, mime_type, issued_at, expires_at, vehicle_id, file_path, vehicle:vehicles(plate)")
    .eq("organization_id", ctx.org.id)
    .order("created_at", { ascending: false })
    .limit(300);
  if (type) query = query.eq("type", type);
  if (vehicleId === "general") query = query.is("vehicle_id", null);
  else if (vehicleId) query = query.eq("vehicle_id", vehicleId);
  if (q) query = isUuid ? query.eq("id", q) : query.ilike("title", `%${q}%`);
  if (sp.expiring === "1") query = query.not("expires_at", "is", null).lte("expires_at", new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)).order("expires_at");
  const { data, error } = await query;
  if (error) console.error("[documents]", error.message);
  const rows = (data ?? []) as unknown as Array<DocumentRow & { file_path: string; vehicle: { plate: string } | null }>;
  const urls = await signedUrls(ctx.supabase, DOCUMENT_BUCKET, rows.map((r) => r.file_path), 600);
  const list: DocumentRow[] = rows.map((r) => ({ ...r, plate: r.vehicle?.plate, url: urls[r.file_path] }));
  const writer = can.writeFleet(ctx.role);

  return (
    <>
      <PageHeader sub={<SubNav group="logbook" />} title={d.title} description={t.simple.pageHelp.documents} />
      <Flash saved={sp.saved} t={t} />
      {writer ? (
        <Card className="mb-6" id="upload">
          <CardHeader title={d.upload} />
          <div className="p-5"><UploadForm vehicles={vehicles} vehicleId={vehicleId && vehicleId !== "general" ? vehicleId : undefined} /></div>
        </Card>
      ) : null}
      <form className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center" role="search">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" aria-hidden />
          <Input name="q" defaultValue={isUuid ? "" : sp.q ?? ""} placeholder={d.searchPlaceholder} className="ps-9" aria-label={t.common.search} />
        </div>
        <Select name="type" defaultValue={type ?? ""} className="lg:w-48" aria-label={d.fields.type}>
          <option value="">{d.allTypes}</option>
          {DOCUMENT_TYPE_VALUES.map((x) => <option key={x} value={x}>{d.types[x]}</option>)}
        </Select>
        <Select name="vehicle" defaultValue={vehicleId ?? ""} className="lg:w-56" aria-label={d.fields.vehicle}>
          <option value="">{t.maintenance.allVehicles}</option>
          <option value="general">{d.general}</option>
          {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
        </Select>
        <label className="flex h-11 items-center gap-2 px-1 text-[13.5px] text-ink-soft">
          <input type="checkbox" name="expiring" value="1" defaultChecked={sp.expiring === "1"} className="accent-[var(--color-electric-600)]" />{d.expiringOnly}
        </label>
        <Button type="submit" variant="secondary">{t.common.search}</Button>
      </form>
      <Card>
        {list.length ? <DocumentList rows={list} t={t} locale={locale} editable={writer} showVehicle /> : <EmptyState icon={<FileText className="h-5 w-5" />} title={d.empty} />}
      </Card>
    </>
  );
}
