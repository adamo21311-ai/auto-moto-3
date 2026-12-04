import { Badge, type Tone } from "@/components/ui/feedback";
import type { Dictionary } from "@/i18n/dictionaries";
import { cn } from "@/lib/cn";
import type { FuelType, VehicleStatus } from "@/lib/types";
import { VehicleArt } from "./vehicle-art";

const STATUS_TONE: Record<VehicleStatus, Tone> = { active: "success", immobilized: "danger", in_service: "warning", sold: "neutral", archived: "neutral" };

export function VehicleStatusBadge({ status, t }: { status: VehicleStatus; t: Dictionary }) {
  return (
    <Badge tone={STATUS_TONE[status]}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {t.vehicles.statuses[status]}
    </Badge>
  );
}

export function VehicleThumb({ url, className, model, fuel }: { url?: string | null; className?: string; model?: string | null; fuel?: FuelType | null }) {
  return (
    <div className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-[14px] ring-1 ring-inset ring-black/5", className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <VehicleArt model={model} fuel={fuel} className="h-full w-full" />
      )}
    </div>
  );
}
