import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { MemberRole, Organization, Subscription } from "@/lib/types";

export const ORG_COOKIE = "org_id";

export interface Membership {
  role: MemberRole;
  organization: Organization;
}

/** The signed-in user (validated with Supabase Auth), or a redirect to /login. */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
});

/**
 * Everything an app page needs: user, profile, memberships and the current organization.
 * The current organization comes from a cookie but is always checked against the user's memberships.
 */
export const getAppContext = cache(async () => {
  const { supabase, user } = await requireUser();

  const [{ data: profile }, { data: rows }] = await Promise.all([
    supabase.from("profiles").select("id, email, full_name, locale").eq("id", user.id).maybeSingle(),
    supabase
      .from("organization_members")
      .select("role, organization:organizations(id, name, account_type, country, currency, locale)")
      .eq("user_id", user.id)
      .order("created_at"),
  ]);

  const memberships = ((rows ?? []) as unknown as Membership[]).filter((m) => m.organization);
  if (memberships.length === 0) redirect("/onboarding");

  const wanted = (await cookies()).get(ORG_COOKIE)?.value;
  const current = memberships.find((m) => m.organization.id === wanted) ?? memberships[0];

  const { data: subscription } = await supabase
    .from("subscriptions")
    .select("organization_id, plan_id, status, trial_ends_at, current_period_end, cancel_at_period_end, plan:plans(*)")
    .eq("organization_id", current.organization.id)
    .maybeSingle();

  return {
    supabase,
    user,
    profile: profile as { id: string; email: string | null; full_name: string | null; locale: string } | null,
    memberships,
    org: current.organization,
    role: current.role,
    subscription: subscription as unknown as Subscription | null,
  };
});

export type AppContext = Awaited<ReturnType<typeof getAppContext>>;

export function subscriptionIsActive(sub: Subscription | null): boolean {
  if (!sub) return false;
  if (sub.status === "active") return true;
  if (sub.status === "trialing") return !sub.trial_ends_at || new Date(sub.trial_ends_at) > new Date();
  if (sub.status === "past_due") return !!sub.current_period_end && new Date(sub.current_period_end).getTime() > Date.now() - 7 * 86400000;
  return false;
}
