import { FileText, Gauge } from "lucide-react";
import { redirect } from "next/navigation";
import { VehicleThumb } from "@/components/app/vehicle-bits";
import { Badge } from "@/components/ui/feedback";
import { Card } from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate, formatNumber } from "@/i18n/format";
import { getAppContext } from "@/lib/context";
import { DOCUMENT_BUCKET } from "@/lib/files";
import { PHOTO_BUCKET, signedUrls } from "@/lib/storage";
import type { FuelType } from "@/lib/types";
import { AppDriverReportForm } from "./report-form";

export async function generateMetadata() {
  return { title: (await getI18n()).t.xDriverSpace.title };
}

/** Home of a driver account: their vehicles, what is due, their papers and a report form. */
export default async function DriverSpacePage() {
  const { t, locale } = await getI18n();
  const ctx = await getAppContext();
  if (ctx.role !== "driver") redirect("/dashboard");
  const s = t.xDriverSpace;

  // Row-level security already restricts every query below to the vehicles assigned to this driver.
  const [{ data: vehicles }, { data: alerts }, { data: docs }, { data: reports }] = await Promise.all([
    ctx.supabase.from("vehicles").select("id, plate, brand, model, fuel, mileage, photo_path").eq("organization_id", ctx.org.id).is("archived_at", null).order("plate"),
    ctx.supabase.rpc("dashboard_alerts", { p_org: ctx.org.id, p_horizon_days: 60 }),
    ctx.supabase.from("vehicle_documents").select("id, vehicle_id, title, type, expires_at, file_path").eq("organization_id", ctx.org.id).order("created_at", { ascending: false }).limit(30),
    ctx.supabase.from("vehicle_reports").select("id, kind, description, mileage, status, created_at, vehicle:vehicles(plate)").eq("reporter_user_id", ctx.user.id).order("created_at", { ascending: false }).limit(10),
  ]);
  const list = vehicles ?? [];
  const [photos, files] = await Promise.all([
    signedUrls(ctx.supabase, PHOTO_BUCKET, list.map((v) => v.photo_path)),
    signedUrls(ctx.supabase, DOCUMENT_BUCKET, (docs ?? []).map((d) => d.file_path), 600),
  ]);
  type Alert = { kind: string; severity: string; vehicle_id: string; label: string; due_date: string | null; due_mileage: number | null };
  const dueFor = (id: string) => ((alerts ?? []) as Alert[]).filter((a) => a.vehicle_id === id && a.kind !== "immobilized");
  const kindLabel = (k: string) => (t.maintenanceKinds as Record<string, string>)[k] ?? k;
  const name = (ctx.profile?.full_name ?? "").split(" ")[0] || "";

  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-6">
      <section className="fade-up overflow-hidden rounded-[26px] bg-[linear-gradient(135deg,#0a1a3f_0%,#1d2a8a_55%,#5b2bd8_100%)] p-6 text-white shadow-[0_24px_60px_-30px_rgb(61_76_240/0.8)] sm:p-8">
        <h1 className="text-[28px] font-bold leading-tight sm:text-[34px]">{fmt(s.hello, { name })}</h1>
        <p className="mt-2 max-w-[560px] text-[15px] text-white/80">{s.intro}</p>
      </section>

      {list.length === 0 ? (
        <Card className="p-6 text-center text-[15px] text-ink-soft">{s.noVehicle}</Card>
      ) : (
        <>
          <div className="stagger grid gap-4 sm:grid-cols-2">
            {list.map((v) => {
              const due = dueFor(v.id);
              return (
                <Card key={v.id} className="lift overflow-hidden">
                  <VehicleThumb url={v.photo_path ? photos[v.photo_path] : null} model={v.model} fuel={v.fuel as FuelType | null} className="aspect-[16/8] w-full rounded-none ring-0" />
                  <div className="flex flex-col gap-3 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="plate">{v.plate}</span>
                      <span className="text-[15px] font-semibold text-ink">{[v.brand, v.model].filter(Boolean).join(" ")}</span>
                    </div>
                    <p className="flex items-center gap-2 text-[14px] text-ink-soft"><Gauge className="h-4 w-4" />{s.currentMileage} : {v.mileage != null ? `${formatNumber(v.mileage, locale)} km` : "—"}</p>
                    <div>
                      <p className="text-[12.5px] font-semibold uppercase tracking-wide text-mute">{s.nextService}</p>
                      {due.length === 0 ? <p className="text-[14px] text-ink-soft">{s.noNext}</p> : (
                        <ul className="mt-1 flex flex-col gap-1">
                          {due.slice(0, 3).map((a, i) => (
                            <li key={i} className="flex flex-wrap items-center gap-2 text-[14px] text-ink">
                              <Badge tone={a.severity === "urgent" ? "danger" : "warning"}>{a.kind === "document" ? a.label : kindLabel(a.label)}</Badge>
                              <span className="text-mute">{a.due_date ? formatDate(a.due_date, locale) : a.due_mileage != null ? `${formatNumber(a.due_mileage, locale)} km` : ""}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="p-5">
            <h2 className="mb-4 text-[18px] font-bold text-ink">{s.reportTitle}</h2>
            <AppDriverReportForm vehicles={list.map((v) => ({ id: v.id, plate: v.plate, label: [v.brand, v.model].filter(Boolean).join(" ") }))} />
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="p-5">
              <h2 className="mb-3 text-[16px] font-bold text-ink">{s.papers}</h2>
              {(docs ?? []).length === 0 ? <p className="text-[14px] text-mute">{s.noPapers}</p> : (
                <ul className="flex flex-col divide-y divide-line">
                  {(docs ?? []).map((d) => (
                    <li key={d.id} className="flex items-center gap-3 py-2.5">
                      <FileText className="h-4 w-4 shrink-0 text-mute" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-medium text-ink">{d.title}</p>
                        <p className="text-[12.5px] text-mute">{(t.documents.types as Record<string, string>)[d.type] ?? d.type}{d.expires_at ? ` · ${formatDate(d.expires_at, locale)}` : ""}</p>
                      </div>
                      {files[d.file_path] ? <a href={files[d.file_path]} target="_blank" rel="noreferrer" className="text-[13.5px] font-semibold text-electric-600">{s.open}</a> : null}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card className="p-5">
              <h2 className="mb-3 text-[16px] font-bold text-ink">{s.myReports}</h2>
              {(reports ?? []).length === 0 ? <p className="text-[14px] text-mute">{s.noReports}</p> : (
                <ul className="flex flex-col divide-y divide-line">
                  {((reports ?? []) as unknown as Array<{ id: string; kind: string; description: string | null; mileage: number | null; status: "open" | "acknowledged" | "resolved"; created_at: string; vehicle: { plate: string } | null }>).map((r) => (
                    <li key={r.id} className="flex items-start gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-medium text-ink">{(t.driverForm.kinds as Record<string, string>)[r.kind]} · {r.vehicle?.plate}</p>
                        <p className="truncate text-[12.5px] text-mute">{formatDate(r.created_at, locale)}{r.description ? ` · ${r.description}` : r.mileage != null ? ` · ${formatNumber(r.mileage, locale)} km` : ""}</p>
                      </div>
                      <Badge tone={r.status === "resolved" ? "success" : r.status === "acknowledged" ? "info" : "neutral"}>{s.statuses[r.status]}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
