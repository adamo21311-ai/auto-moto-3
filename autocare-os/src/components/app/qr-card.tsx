import { Download, Power, QrCode, RefreshCw } from "lucide-react";
import { generateQr, setQrActive } from "@/app/(app)/vehicles/qr-actions";
import { Upsell } from "@/components/app/feature-gate";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmAction, CopyField } from "@/components/ui/client";
import { Notice } from "@/components/ui/feedback";
import type { Dictionary } from "@/i18n/dictionaries";
import { qrSvg, qrUrl } from "@/lib/qr";

export async function QrCard({ vehicleId, qr, enabled, writer, t }: { vehicleId: string; qr: { token: string; active: boolean } | null; enabled: boolean; writer: boolean; t: Dictionary }) {
  const q = t.qr;
  return (
    <Card>
      <CardHeader title={<span className="inline-flex items-center gap-2"><QrCode className="h-4 w-4" />{q.title}</span>} description={q.body} />
      <div className="p-5">
        {!enabled ? (
          <Upsell feature="qr_codes" t={t} compact />
        ) : !qr ? (
          writer ? <ConfirmAction action={generateQr.bind(null, vehicleId)} label={q.generate} message={q.body} variant="primary" confirmVariant="primary" icon={<QrCode className="h-4 w-4" />} /> : null
        ) : (
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <div
              className={`h-44 w-44 shrink-0 rounded-[12px] border border-line bg-white p-2 [&>svg]:h-full [&>svg]:w-full ${qr.active ? "" : "opacity-30"}`}
              role="img"
              aria-label={q.title}
              dangerouslySetInnerHTML={{ __html: await qrSvg(qr.token) }}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {!qr.active ? <Notice tone="warning">{q.disabled}</Notice> : null}
              <div>
                <p className="mb-1.5 text-[13px] font-semibold text-ink-soft">{q.link}</p>
                <CopyField value={qrUrl(qr.token)} />
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={`/api/qr/${vehicleId}`} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-line-strong px-3 text-[13px] font-semibold text-ink hover:bg-canvas"><Download className="h-4 w-4" />{q.download}</a>
                {writer ? (
                  <>
                    <ConfirmAction action={generateQr.bind(null, vehicleId)} label={q.regenerate} message={q.confirmRegenerate} size="sm" icon={<RefreshCw className="h-4 w-4" />} />
                    <ConfirmAction action={setQrActive.bind(null, vehicleId, !qr.active)} label={qr.active ? q.disable : q.enable} message={qr.active ? q.disabled : q.body} size="sm" variant="ghost" confirmVariant={qr.active ? "danger" : "primary"} icon={<Power className="h-4 w-4" />} />
                  </>
                ) : null}
              </div>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
