import { NextResponse } from "next/server";
import { requireUser } from "@/lib/context";

export const dynamic = "force-dynamic";

/** GDPR access / portability: everything the signed-in user can see about themselves and the organizations they manage. */
export async function GET() {
  const { supabase, user } = await requireUser();
  const [{ data: profile }, { data: memberships }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("organization_members").select("role, created_at, organization:organizations(*)").eq("user_id", user.id),
  ]);
  const organizations = [];
  for (const m of (memberships ?? []) as unknown as Array<{ role: string; created_at: string; organization: { id: string } }>) {
    const org = { membership: { role: m.role, since: m.created_at }, organization: m.organization } as Record<string, unknown>;
    if (["owner", "admin", "manager"].includes(m.role)) {
      const id = m.organization.id;
      const tables = ["vehicles", "maintenance_records", "expenses", "vehicle_documents", "drivers", "vehicle_reports", "scan_history", "qr_codes", "notifications", "ai_reports"] as const;
      const results = await Promise.all(tables.map((tb) => supabase.from(tb).select("*").eq("organization_id", id)));
      tables.forEach((tb, i) => (org[tb] = results[i].data ?? []));
    }
    organizations.push(org);
  }
  const body = JSON.stringify({ exported_at: new Date().toISOString(), account: { id: user.id, email: user.email, created_at: user.created_at }, profile, organizations }, null, 2);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="autocare-mes-donnees-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
