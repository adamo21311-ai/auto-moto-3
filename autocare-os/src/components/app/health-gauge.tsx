/** Circular gauge (0–100) with an animated stroke. */
export function HealthGauge({ value, label }: { value: number; label: string }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const color = value >= 80 ? "#22c55e" : value >= 60 ? "#3d74ff" : value >= 40 ? "#f59e0b" : "#f43f5e";
  return (
    <div className="relative h-[132px] w-[132px] shrink-0">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(255 255 255 / 0.14)" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)}
          style={{ animation: "gauge 1.2s cubic-bezier(0.2,0.7,0.2,1) both", ["--gauge-from" as string]: c }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="tnum text-[30px] font-bold leading-none text-white">{value}</span>
        <span className="mt-1 max-w-[84px] text-center text-[10.5px] font-semibold leading-tight" style={{ color }}>{label}</span>
      </div>
    </div>
  );
}
