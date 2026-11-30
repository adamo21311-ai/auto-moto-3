import { NextResponse, type NextRequest } from "next/server";
import { getAppContext } from "@/lib/context";
import { qrSvg } from "@/lib/qr";

// Downloads the vehicle's QR code as an SVG file (members of the organization only).
export async function GET(_: NextRequest, { params }: { params: Promise<{ vehicleId: string }> }) {
  const { vehicleId } = await params;
  const ctx = await getAppContext();
  const { data } = await ctx.supabase
    .from("qr_codes").select("token, vehicle:vehicles(plate)").eq("vehicle_id", vehicleId).eq("organization_id", ctx.org.id).maybeSingle();
  if (!data) return new NextResponse("Not found", { status: 404 });
  const plate = ((data.vehicle as unknown as { plate: string } | null)?.plate ?? "vehicle").replace(/[^\w-]+/g, "_");
  return new NextResponse(await qrSvg(data.token), {
    headers: { "Content-Type": "image/svg+xml", "Content-Disposition": `attachment; filename="qr-${plate}.svg"`, "Cache-Control": "private, no-store" },
  });
}
