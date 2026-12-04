/** Only allows same-site relative paths, to avoid open redirects through ?next=. */
export function safeNext(value: unknown, fallback = "/dashboard"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}

type RoleReader = { from: (t: "organization_members") => { select: (c: string) => { eq: (k: string, v: string) => PromiseLike<{ data: Array<{ organization_id: string; role: string }> | null }> } } };

/**
 * Landing page after sign-in or accepting an invitation: driver accounts go straight to their space
 * (a second redirect from /dashboard during a server action leaves the client router looping).
 */
export async function homePath(supabase: unknown, userId: string, orgId?: string | null): Promise<string> {
  const { data } = await (supabase as RoleReader).from("organization_members").select("organization_id, role").eq("user_id", userId);
  const rows = data ?? [];
  const active = rows.find((r) => r.organization_id === orgId) ?? rows[0];
  return active?.role === "driver" ? "/driver" : "/dashboard";
}
