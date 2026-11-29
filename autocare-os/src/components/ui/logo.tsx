import { cn } from "@/lib/cn";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn("h-8 w-8 shrink-0", className)}>
      <rect width="64" height="64" rx="14" fill="#0a1a3f" />
      <path d="M14 40a18 18 0 0 1 36 0" fill="none" stroke="#9fb0d4" strokeWidth="5" strokeLinecap="round" />
      <path d="M32 40 42 24" stroke="#3d74ff" strokeWidth="5" strokeLinecap="round" />
      <circle cx="32" cy="40" r="5" fill="#fff" />
    </svg>
  );
}

export function Logo({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={inverted ? "ring-1 ring-white/15 rounded-[10px]" : undefined} />
      <span className={cn("text-[17px] font-bold tracking-tight", inverted ? "text-white" : "text-navy-900")}>
        AutoCare <span className={inverted ? "text-electric-500" : "text-electric-600"}>OS</span>
      </span>
    </span>
  );
}
