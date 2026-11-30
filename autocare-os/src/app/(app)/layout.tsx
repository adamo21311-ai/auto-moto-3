import { AppShell } from "@/components/app/shell";
import { getAppContext } from "@/lib/context";

// No loading.tsx in this segment on purpose: with Next.js 15.5, a segment-level loading boundary made
// server actions that call revalidatePath() stay pending forever on the client (intermittently).
// Forms show their own pending state instead (SubmitButton / ConfirmAction).
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getAppContext();
  // RLS limits this to notifications addressed to the user (or to managers, for managers).
  const { count: unread } = await ctx.supabase
    .from("notifications").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id).is("read_at", null);
  return (
    <AppShell
      user={{ name: ctx.profile?.full_name ?? "", email: ctx.user.email ?? "" }}
      org={{ id: ctx.org.id, name: ctx.org.name }}
      role={ctx.role}
      unread={unread ?? 0}
      orgs={ctx.memberships.map((m) => ({ id: m.organization.id, name: m.organization.name }))}
    >
      {children}
    </AppShell>
  );
}
