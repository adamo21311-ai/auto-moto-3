import { AppShell } from "@/components/app/shell";
import { getAppContext } from "@/lib/context";

// No loading.tsx in this segment on purpose: with Next.js 15.5, a segment-level loading boundary made
// server actions that call revalidatePath() stay pending forever on the client (intermittently).
// Forms show their own pending state instead (SubmitButton / ConfirmAction).
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getAppContext();
  return (
    <AppShell
      user={{ name: ctx.profile?.full_name ?? "", email: ctx.user.email ?? "" }}
      org={{ id: ctx.org.id, name: ctx.org.name }}
      role={ctx.role}
      orgs={ctx.memberships.map((m) => ({ id: m.organization.id, name: m.organization.name }))}
    >
      {children}
    </AppShell>
  );
}
