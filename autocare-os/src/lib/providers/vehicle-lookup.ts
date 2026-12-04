import "server-only";
import { demoProvidersAllowed } from "./demo-guard";
import type { FuelType } from "@/lib/types";

/**
 * Vehicle characteristics lookup from an AUTHORIZED data source (licensed registry reseller, fleet API…).
 * AutoCare OS never claims access to national registration files: without a configured source, the user
 * completes the record manually. Missing fields stay empty; nothing is inferred.
 *
 * VEHICLE_LOOKUP_PROVIDER = "http" | "demo"
 *  - http: GET VEHICLE_LOOKUP_URL with "{plate}" and "{country}" placeholders, header Authorization: Bearer VEHICLE_LOOKUP_TOKEN.
 *          The endpoint must answer JSON using the field names of VehicleLookupData (adapt with a small proxy if needed).
 *  - demo: returns a clearly labelled sample, for demonstrations only.
 */
export interface VehicleLookupData {
  brand?: string | null;
  model?: string | null;
  version?: string | null;
  engine?: string | null;
  fuel?: FuelType | null;
  power_hp?: number | null;
  year?: number | null;
  first_registration_date?: string | null;
  vin?: string | null;
}
export interface VehicleLookupResult {
  provider: string;
  demo: boolean;
  data: VehicleLookupData | null;
}

const FUELS: FuelType[] = ["petrol", "diesel", "hybrid", "plugin_hybrid", "electric", "lpg", "cng", "hydrogen", "other"];

/** Keeps only well-formed values; anything else is dropped rather than guessed. */
export function sanitizeLookup(raw: unknown): VehicleLookupData | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, max = 120) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const int = (v: unknown, min: number, max: number) => {
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };
  const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const data: VehicleLookupData = {
    brand: str(r.brand, 80),
    model: str(r.model, 80),
    version: str(r.version),
    engine: str(r.engine),
    fuel: FUELS.includes(r.fuel as FuelType) ? (r.fuel as FuelType) : null,
    power_hp: int(r.power_hp, 1, 3000),
    year: int(r.year, 1886, new Date().getFullYear() + 1),
    first_registration_date: date(r.first_registration_date),
    vin: typeof r.vin === "string" && /^[A-HJ-NPR-Z0-9]{11,17}$/i.test(r.vin) ? r.vin.toUpperCase() : null,
  };
  return Object.values(data).some((v) => v != null) ? data : null;
}

export function vehicleLookupProvider(): "http" | "demo" | null {
  const p = process.env.VEHICLE_LOOKUP_PROVIDER;
  if (p === "http" && process.env.VEHICLE_LOOKUP_URL) return "http";
  if (p === "demo" && demoProvidersAllowed()) return "demo";
  return null;
}

export async function lookupVehicle(plate: string, country: string | null): Promise<VehicleLookupResult | null> {
  const provider = vehicleLookupProvider();
  if (!provider) return null;
  if (provider === "demo") {
    return {
      provider: "demo",
      demo: true,
      data: { brand: "Renault", model: "Clio", version: "V Business", engine: "1.5 Blue dCi 100", fuel: "diesel", power_hp: 100, year: 2021, first_registration_date: "2021-03-15" },
    };
  }
  const url = process.env.VEHICLE_LOOKUP_URL!
    .replace("{plate}", encodeURIComponent(plate))
    .replace("{country}", encodeURIComponent(country ?? ""));
  const res = await fetch(url, {
    headers: process.env.VEHICLE_LOOKUP_TOKEN ? { Authorization: `Bearer ${process.env.VEHICLE_LOOKUP_TOKEN}` } : {},
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 404) return { provider, demo: false, data: null };
  if (!res.ok) throw new Error(`vehicle lookup ${res.status}`);
  return { provider, demo: false, data: sanitizeLookup(await res.json()) };
}
