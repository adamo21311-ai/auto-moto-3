import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { ResetForm } from "../forms";

export async function generateMetadata() {
  return { title: (await getI18n()).t.auth.resetTitle };
}

export default async function ResetPage() {
  // The recovery link signs the user in through /auth/callback before landing here.
  if (isSupabaseConfigured) {
    const { data: { user } } = await (await createClient()).auth.getUser();
    if (!user) redirect("/forgot-password");
  }
  return <ResetForm />;
}
