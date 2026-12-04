import { Download, LifeBuoy, LogOut, ShieldAlert } from "lucide-react";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app/shell";
import { ClientRedirect } from "@/components/app/client-redirect";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { getAppContext } from "@/lib/context";
import { mutedTypes } from "@/lib/notifications";

// Pages a driver account may open; everything else sends them to their own space.
const DRIVER_PAGES = ["/driver", "/notifications", "/settings", "/support"];
// After a server-action redirect (login, invitation), x-pathname is still the page that posted the form:
// those paths are not app pages, so the check is left to the destination page (e.g. /dashboard).
const OUTSIDE_APP = ["/login", "/signup", "/invite", "/onboarding", "/auth", "/forgot", "/reset", "/contact", "/legal", "/q/"];

// No loading.tsx in this segment on purpose: with Next.js 15.5, a segment-level loading boundary made
// server actions that call revalidatePath() stay pending forever on the client (intermittently).
// Forms show their own pending state instead (SubmitButton / ConfirmAction).
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getAppContext();
  const h = await headers();
  const path = h.get("x-pathname") ?? "";
  const appPath = path && path !== "/" && !OUTSIDE_APP.some((p) => path.startsWith(p));
  if (ctx.role === "driver" && appPath && !DRIVER_PAGES.some((p) => path === p || path.startsWith(p + "/"))) {
    // Full page load: HTTP redirect. Client navigation (RSC request): redirect from the browser.
    if (!h.get("rsc") && !h.get("next-action")) redirect("/driver");
    const { t } = await getI18n();
    return <ClientRedirect to="/driver" label={t.xDriverSpace.title} />;
  }

  if (ctx.org.disabled_at && !path.startsWith("/support")) return <Suspended />;

  // RLS limits this to notifications addressed to the user (or to managers, for managers).
  const muted = mutedTypes(ctx.profile?.notification_prefs, "app");
  let unreadQuery = ctx.supabase.from("notifications").select("id", { count: "exact", head: true }).eq("organization_id", ctx.org.id).is("read_at", null);
  if (muted.length) unreadQuery = unreadQuery.not("type", "in", `(${muted.join(",")})`);
  const [{ count: unread }, { data: vehicles }] = await Promise.all([
    unreadQuery,
    ctx.role === "driver"
      ? Promise.resolve({ data: [] as Array<{ id: string; plate: string; brand: string | null; model: string | null }> })
      : ctx.supabase.from("vehicles").select("id, plate, brand, model").eq("organization_id", ctx.org.id).is("archived_at", null).order("plate").limit(300),
  ]);
  return (
    <AppShell
      user={{ name: ctx.profile?.full_name ?? "", email: ctx.user.email ?? "" }}
      org={{ id: ctx.org.id, name: ctx.org.name }}
      role={ctx.role}
      unread={unread ?? 0}
      theme={(await cookies()).get("theme")?.value === "dark" ? "dark" : "light"}
      vehicles={(vehicles ?? []).map((v) => ({ id: v.id, plate: v.plate, label: [v.brand, v.model].filter(Boolean).join(" ") }))}
      orgs={ctx.memberships.map((m) => ({ id: m.organization.id, name: m.organization.name }))}
    >
      {children}
    </AppShell>
  );
}

/** Shown instead of the app when a platform administrator suspended the organization. */
async function Suspended() {
  const { t } = await getI18n();
  const ctx = await getAppContext();
  const s = t.xSuspended;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-[520px] rounded-[24px] border border-line bg-surface p-8 text-center shadow-[var(--shadow-card)]">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-danger-100 text-danger-700"><ShieldAlert className="h-7 w-7" /></span>
        <h1 className="mt-4 text-[24px] font-bold text-ink">{s.title}</h1>
        <p className="mt-2 text-[15px] text-ink-soft">{fmt(s.body, { org: ctx.org.name })}</p>
        {ctx.org.disabled_reason ? <p className="mt-2 text-[14px] text-mute">{fmt(s.reason, { reason: ctx.org.disabled_reason })}</p> : null}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/support" className="press inline-flex h-11 items-center gap-2 rounded-[12px] bg-brand px-4 text-[14.5px] font-semibold text-white"><LifeBuoy className="h-4 w-4" />{s.contact}</Link>
          <a href="/api/me/export" className="press inline-flex h-11 items-center gap-2 rounded-[12px] border border-line px-4 text-[14.5px] font-semibold text-ink"><Download className="h-4 w-4" />{s.export}</a>
          <form action="/auth/signout" method="post">
            <button type="submit" className="press inline-flex h-11 items-center gap-2 rounded-[12px] px-4 text-[14.5px] font-semibold text-mute"><LogOut className="h-4 w-4" />{t.nav.signOut}</button>
          </form>
        </div>
      </div>
    </main>
  );
}
