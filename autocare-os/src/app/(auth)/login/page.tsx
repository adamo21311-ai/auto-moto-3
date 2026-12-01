import { getI18n } from "@/i18n/server";
import { safeNext } from "@/lib/safe-redirect";
import { LoginForm } from "../forms";

export async function generateMetadata() {
  return { title: (await getI18n()).t.auth.loginTitle };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; deleted?: string }> }) {
  const sp = await searchParams;
  return <LoginForm next={sp.next ? safeNext(sp.next) : undefined} linkError={sp.error === "link"} deleted={sp.deleted === "1"} />;
}
