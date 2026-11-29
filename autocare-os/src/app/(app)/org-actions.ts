"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ORG_COOKIE, requireUser } from "@/lib/context";

export async function switchOrganization(orgId: string) {
  const { supabase, user } = await requireUser();
  // Only switch to an organization the user really belongs to.
  const { data } = await supabase.from("organization_members").select("organization_id").eq("user_id", user.id).eq("organization_id", orgId).maybeSingle();
  if (!data) return;
  (await cookies()).set(ORG_COOKIE, orgId, { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365 });
  redirect("/dashboard");
}
