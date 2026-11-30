"use client";

import { Camera, CheckCircle2, ImageUp, Keyboard, RotateCcw, Search, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge, Notice, Spinner } from "@/components/ui/feedback";
import { Input } from "@/components/ui/form";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { lookupPlate, scanPlate, type LookupResult, type ScanResult } from "./actions";

type Step = "capture" | "confirm" | "result";

/** Live camera preview with a capture button; falls back to the file picker when unavailable. */
function LiveCamera({ onCapture, onClose }: { onCapture: (blob: Blob) => void; onClose: () => void }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let stream: MediaStream | null = null;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 } }, audio: false })
      .then((s) => {
        stream = s;
        if (video.current) video.current.srcObject = s;
      })
      .catch(() => setError(true));
    return () => stream?.getTracks().forEach((tr) => tr.stop());
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-navy-950" role="dialog" aria-modal="true">
      <div className="relative flex-1">
        {error ? (
          <p className="p-6 text-center text-white">{t.autoscan.scanFailed}</p>
        ) : (
          <video ref={video} autoPlay playsInline muted className="h-full w-full object-contain" />
        )}
        <div className="pointer-events-none absolute inset-x-6 top-1/2 h-28 -translate-y-1/2 rounded-[12px] border-2 border-dashed border-electric-500/80 sm:inset-x-1/4" aria-hidden />
        <button type="button" onClick={onClose} className="absolute end-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-black/40 text-white" aria-label={t.common.close}>
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="flex justify-center p-6 pb-[max(24px,env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={error}
          aria-label={t.autoscan.takePhoto}
          className="h-18 w-18 rounded-full border-4 border-white bg-white/20 disabled:opacity-40"
          onClick={() => {
            const v = video.current;
            if (!v || !v.videoWidth) return;
            const canvas = document.createElement("canvas");
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            canvas.getContext("2d")?.drawImage(v, 0, 0);
            canvas.toBlob((b) => b && onCapture(b), "image/jpeg", 0.9);
          }}
        />
      </div>
    </div>
  );
}

export function Scanner({ providerMode, lookupConfigured }: { providerMode: "none" | "demo" | "live"; lookupConfigured: boolean }) {
  const { t } = useI18n();
  const a = t.autoscan;
  const [step, setStep] = useState<Step>("capture");
  const [pending, start] = useTransition();
  const [camera, setCamera] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [plate, setPlate] = useState("");
  const [lookup, setLookup] = useState<LookupResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const submitImage = (blob: Blob | null) => {
    setError(null);
    setCamera(false);
    if (blob) setPreview(URL.createObjectURL(blob));
    start(async () => {
      const fd = new FormData();
      if (blob) fd.append("image", blob, blob instanceof File ? blob.name : "capture.jpg");
      const r = await scanPlate(fd);
      if (r.error) {
        setError(r.error);
        return;
      }
      setScan(r);
      setPlate(r.candidates?.[0]?.plate ?? "");
      setStep("confirm");
    });
  };

  const runLookup = () => {
    if (!scan?.scanId) return;
    setError(null);
    start(async () => {
      const r = await lookupPlate(scan.scanId!, plate);
      if (r.error) {
        setError(r.error);
        return;
      }
      setLookup(r);
      setStep("result");
    });
  };

  const reset = () => {
    setStep("capture");
    setScan(null);
    setLookup(null);
    setPlate("");
    setPreview(null);
    setError(null);
  };

  const f = t.vehicles.fields;
  const fieldRows: Array<[string, string | number | null | undefined]> = lookup?.data
    ? [
        [f.brand, lookup.data.brand], [f.model, lookup.data.model], [f.version, lookup.data.version], [f.engine, lookup.data.engine],
        [f.fuel, lookup.data.fuel ? t.vehicles.fuels[lookup.data.fuel] : null], [f.power, lookup.data.power_hp], [f.year, lookup.data.year],
        [f.firstRegistration, lookup.data.first_registration_date], [f.vin, lookup.data.vin],
      ]
    : [];

  return (
    <div className="flex flex-col gap-4">
      {providerMode === "none" ? <Notice tone="info">{a.providerNone}</Notice> : null}
      {providerMode === "demo" ? <Notice tone="warning">{a.providerDemo}</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {camera ? <LiveCamera onCapture={submitImage} onClose={() => setCamera(false)} /> : null}

      <Card className="overflow-hidden">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="max-h-[320px] w-full bg-navy-950 object-contain" />
        ) : null}

        {step === "capture" ? (
          <div className="flex flex-col items-center gap-4 p-6 text-center sm:p-10">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-electric-50 text-electric-600"><Camera className="h-6 w-6" /></div>
            <p className="max-w-[46ch] text-[14px] text-mute">{a.photoHint}</p>
            {pending ? (
              <p className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Spinner />{a.analyzing}</p>
            ) : (
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Button size="lg" onClick={() => (typeof navigator.mediaDevices?.getUserMedia === "function" ? setCamera(true) : fileInput.current?.click())}>
                  <Camera className="h-4 w-4" />{a.takePhoto}
                </Button>
                <Button size="lg" variant="secondary" onClick={() => fileInput.current?.click()}>
                  <ImageUp className="h-4 w-4" />{a.importPhoto}
                </Button>
              </div>
            )}
            {!pending ? (
              <button type="button" className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-electric-600 hover:underline" onClick={() => submitImage(null)}>
                <Keyboard className="h-4 w-4" />{a.skipPhoto}
              </button>
            ) : null}
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" data-testid="scan-file"
              onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) submitImage(file); }} />
          </div>
        ) : null}

        {step === "confirm" && scan ? (
          <div className="flex flex-col gap-4 p-5 sm:p-6">
            {scan.recognitionFailed ? <Notice tone="warning">{a.scanFailed}</Notice> : null}
            {scan.provider && !scan.recognitionFailed && !scan.candidates?.length ? <Notice tone="warning">{a.noPlate}</Notice> : null}
            {scan.candidates?.length ? (
              <div>
                <p className="text-[13px] font-semibold text-mute">{a.detected}{scan.demo ? <Badge tone="warning" className="ms-2">DEMO</Badge> : null}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {scan.candidates.map((c, i) => (
                    <button key={c.plate} type="button" onClick={() => setPlate(c.plate)}
                      className={`flex items-center gap-2 rounded-[10px] border px-3 py-2 text-start ${plate === c.plate ? "border-electric-600 bg-electric-50" : "border-line-strong"}`}>
                      <span className="plate text-[14px]">{c.plate}</span>
                      {c.confidence != null ? <span className="text-[12px] text-mute">{fmt(a.confidence, { pct: Math.round(c.confidence * 100) })}</span> : null}
                      {i === 0 ? null : <span className="sr-only">{a.candidates}</span>}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-ink-soft">{scan.candidates?.length ? a.correct : a.plateLabel}</span>
              <Input value={plate} onChange={(e) => setPlate(e.target.value)} autoCapitalize="characters" autoComplete="off" placeholder="AB-123-CD"
                className="font-[family-name:var(--font-plate)] text-[20px] font-bold uppercase tracking-wider" aria-label={a.plateLabel}
                onKeyDown={(e) => { if (e.key === "Enter") runLookup(); }} />
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button size="lg" disabled={pending || plate.replace(/[^a-z0-9]/gi, "").length < 2} onClick={runLookup}>
                {pending ? <Spinner /> : <Search className="h-4 w-4" />}{pending ? a.searching : a.search}
              </Button>
              <Button size="lg" variant="ghost" onClick={reset}><RotateCcw className="h-4 w-4" />{a.restart}</Button>
            </div>
          </div>
        ) : null}

        {step === "result" && lookup ? (
          <div className="flex flex-col gap-4 p-5 sm:p-6">
            <p className="plate self-start text-[18px]">{lookup.plate}</p>
            {lookup.existing ? (
              <>
                <Notice tone="success">{a.existing}{lookup.existing.label ? ` (${lookup.existing.label})` : ""}</Notice>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <ButtonLink href={`/vehicles/${lookup.existing.id}`} size="lg">{a.openVehicle}</ButtonLink>
                  <Button size="lg" variant="ghost" onClick={reset}><RotateCcw className="h-4 w-4" />{a.restart}</Button>
                </div>
              </>
            ) : (
              <>
                {lookup.status === "found" ? (
                  <>
                    <Notice tone={lookup.demo ? "warning" : "success"}>{lookup.demo ? a.lookupDemo : fmt(a.lookupFound, { provider: lookup.provider ?? "" })}</Notice>
                    <dl className="grid gap-x-6 sm:grid-cols-2">
                      {fieldRows.map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-3 border-b border-line py-2 text-[14px]">
                          <dt className="text-mute">{label}</dt>
                          <dd className="text-end font-medium text-ink">{value ?? <span className="font-normal text-mute">{t.common.notSet}</span>}</dd>
                        </div>
                      ))}
                    </dl>
                  </>
                ) : (
                  <Notice tone={lookup.status === "error" ? "warning" : "info"}>
                    {lookup.status === "not_found" ? a.lookupNotFound : lookup.status === "error" ? a.lookupError : a.lookupNone}
                  </Notice>
                )}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <ButtonLink href={`/vehicles/new?scan=${scan?.scanId}`} size="lg"><CheckCircle2 className="h-4 w-4" />{a.createRecord}</ButtonLink>
                  <Button size="lg" variant="ghost" onClick={reset}><RotateCcw className="h-4 w-4" />{a.restart}</Button>
                </div>
              </>
            )}
          </div>
        ) : null}
      </Card>
      {!lookupConfigured && step === "capture" ? <p className="text-[12.5px] text-mute">{a.lookupNone}</p> : null}
    </div>
  );
}
