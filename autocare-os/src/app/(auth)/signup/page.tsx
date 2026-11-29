import { getI18n } from "@/i18n/server";
import { SignupForm } from "../forms";

export async function generateMetadata() {
  return { title: (await getI18n()).t.auth.signupTitle };
}

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ invite?: string; email?: string }> }) {
  const sp = await searchParams;
  return <SignupForm invite={sp.invite} inviteEmail={sp.invite ? sp.email : undefined} />;
}
