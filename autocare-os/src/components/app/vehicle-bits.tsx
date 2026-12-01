import { Car } from "lucide-react";
import { Badge, type Tone } from "@/components/ui/feedback";
import type { Dictionary } from "@/i18n/dictionaries";
import { cn } from "@/lib/cn";
import type { VehicleStatus } from "@/lib/types";

const STATUS_TONE: Record<VehicleStatus, Tone> = { active: "success", immobilized: "danger", in_service: "warning", sold: "neutral", archived: "neutral" };

export function VehicleStatusBadge({ status, t }: { status: VehicleStatus; t: Dictionary }) {
  return (
    <Badge tone={STATUS_TONE[status]}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {t.vehicles.statuses[status]}
    </Badge>
  );
}

export function VehicleThumb({ url, className }: { url?: string | null; className?: string }) {
  return (
    <div className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-[var(--gradient-soft)] text-electric-600 ring-1 ring-inset ring-electric-100", className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <Car className="h-1/2 w-1/2" aria-hidden />
      )}
    </div>
  );
}
