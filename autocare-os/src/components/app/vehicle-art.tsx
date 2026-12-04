import type { FuelType } from "@/lib/types";

const PALETTE: Record<string, [string, string]> = {
  electric: ["#10b981", "#0d9488"],
  hybrid: ["#06b6d4", "#2563eb"],
  plugin_hybrid: ["#06b6d4", "#2563eb"],
  diesel: ["#3d74ff", "#5b4cf0"],
  petrol: ["#f59e0b", "#ef4444"],
  lpg: ["#a855f7", "#ec4899"],
  cng: ["#a855f7", "#ec4899"],
  hydrogen: ["#22d3ee", "#6366f1"],
  other: ["#64748b", "#334155"],
};

const VAN = /(master|transit|berlingo|kangoo|trafic|sprinter|jumpy|expert|vito|partner|ducato|boxer|jumper|movano|vivaro|proace|crafter|caddy|transporter|daily|doblo|scudo|nv\d|primastar|custom)/i;

/** Illustrated placeholder when a vehicle has no photo: van or car silhouette, coloured by fuel type. */
export function VehicleArt({ model, fuel, className }: { model?: string | null; fuel?: FuelType | null; className?: string }) {
  const [a, b] = PALETTE[fuel ?? "other"] ?? PALETTE.other;
  const van = VAN.test(model ?? "");
  const id = `g-${fuel ?? "x"}-${van ? "v" : "c"}`;
  return (
    <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" className={className} role="img" aria-hidden>
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a} stopOpacity="0.18" /><stop offset="1" stopColor={b} stopOpacity="0.28" /></linearGradient>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>
      </defs>
      <rect width="160" height="100" fill={`url(#${id}-bg)`} />
      <circle cx="132" cy="18" r="26" fill={b} opacity="0.12" />
      <ellipse cx="80" cy="82" rx="60" ry="5" fill="#0a1a3f" opacity="0.12" />
      {van ? (
        <g>
          <path d="M22 72V36q0-8 8-8h68q6 0 10 5l20 20q6 6 10 6h2q5 0 5 6v7q0 4-4 4H26q-4 0-4-4z" fill={`url(#${id}-body)`} />
          <path d="M100 34h-2v20h32l-18-17q-3-3-6-3z" fill="#fff" opacity="0.85" />
          <rect x="32" y="36" width="56" height="16" rx="3" fill="#fff" opacity="0.25" />
          <rect x="94" y="58" width="6" height="2" rx="1" fill="#fff" opacity="0.8" />
        </g>
      ) : (
        <g>
          <path d="M18 70v-8q0-6 6-8l16-4 16-14q5-4 12-4h30q7 0 12 4l16 14 16 3q8 2 8 9v8q0 4-4 4H22q-4 0-4-4z" fill={`url(#${id}-body)`} />
          <path d="M60 38q3-3 8-3h12v15H48z" fill="#fff" opacity="0.85" />
          <path d="M84 35h12q5 0 8 3l11 12H84z" fill="#fff" opacity="0.85" />
          <rect x="124" y="56" width="8" height="3" rx="1.5" fill="#fff" opacity="0.9" />
        </g>
      )}
      <circle cx="46" cy="74" r="11" fill="#0d1526" /><circle cx="46" cy="74" r="4.5" fill="#cbd5e1" />
      <circle cx="116" cy="74" r="11" fill="#0d1526" /><circle cx="116" cy="74" r="4.5" fill="#cbd5e1" />
    </svg>
  );
}
