import { AlertTriangle, CheckCircle2, Info, OctagonAlert } from "lucide-react";
import { cn } from "@/lib/cn";

export type Tone = "neutral" | "info" | "success" | "warning" | "danger";

const badgeTones: Record<Tone, string> = {
  neutral: "bg-canvas text-ink-soft border-line",
  info: "bg-electric-50 text-electric-700 border-electric-100",
  success: "bg-success-100 text-success-700 border-success-100",
  warning: "bg-warning-100 text-warning-700 border-warning-100",
  danger: "bg-danger-100 text-danger-700 border-danger-100",
};

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap", badgeTones[tone], className)}>
      {children}
    </span>
  );
}

const noticeTones: Record<Exclude<Tone, "neutral">, { box: string; Icon: typeof Info }> = {
  info: { box: "border-electric-100 bg-electric-50 text-navy-800", Icon: Info },
  success: { box: "border-success-100 bg-success-100/60 text-success-700", Icon: CheckCircle2 },
  warning: { box: "border-warning-100 bg-warning-100/60 text-warning-700", Icon: AlertTriangle },
  danger: { box: "border-danger-100 bg-danger-100/60 text-danger-700", Icon: OctagonAlert },
};

export function Notice({ tone = "info", title, children, className }: { tone?: Exclude<Tone, "neutral">; title?: string; children?: React.ReactNode; className?: string }) {
  const { box, Icon } = noticeTones[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("flex gap-3 rounded-[12px] border px-4 py-3 text-[14px]", box, className)}>
      <Icon className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden />
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title && "mt-0.5", "break-words")}>{children}</div> : null}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, body, action, className }: { icon?: React.ReactNode; title: string; body?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {icon ? <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-navy-100 text-navy-700">{icon}</div> : null}
      <p className="text-[16px] font-semibold text-ink">{title}</p>
      {body ? <p className="mt-1 max-w-[46ch] text-[14px] text-mute">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-[8px] bg-line/70", className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={cn("inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-e-transparent", className)} />;
}
