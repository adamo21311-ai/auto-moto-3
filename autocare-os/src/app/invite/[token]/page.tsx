import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/feedback";
import { Logo } from "@/components/ui/logo";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { MemberRole } from "@/lib/types";
import { AcceptInvitation } from "./accept";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t } = await getI18n();
  let content: React.ReactNode = <Notice tone="danger">{t.invite.invalid}</Notice>;

  if (isSupabaseConfigured) {
    const supabase = await createClient();
    const [{ data: rows }, { data: { user } }] = await Promise.all([
      supabase.rpc("invitation_preview", { p_token: token }),
      supabase.auth.getUser(),
    ]);
    const inv = (rows as Array<{ organization_name: string; email: string; role: MemberRole; expired: boolean; accepted: boolean }> | null)?.[0];
    if (inv) {
      const next = `/invite/${encodeURIComponent(token)}`;
      content = (
        <div className="flex flex-col gap-5">
          <p className="text-[16px] text-ink">{fmt(t.invite.body, { org: inv.organization_name, role: t.roles[inv.role].toLowerCase() })}</p>
          <p className="text-[13.5px] text-mute">{fmt(t.invite.forEmail, { email: inv.email })}</p>
          {inv.accepted ? (
            <Notice tone="warning">{t.invite.used}</Notice>
          ) : inv.expired ? (
            <Notice tone="warning">{t.invite.expired}</Notice>
          ) : user ? (
            <AcceptInvitation token={token} />
          ) : (
            <>
              <p className="text-[14px] text-ink-soft">{fmt(t.invite.loginFirst, { email: inv.email })}</p>
              <div className="flex flex-wrap gap-2">
                <ButtonLink href={`/signup?invite=${encodeURIComponent(token)}&email=${encodeURIComponent(inv.email)}`}>{t.auth.signupLink}</ButtonLink>
                <ButtonLink href={`/login?next=${encodeURIComponent(next)}`} variant="secondary">{t.auth.loginLink}</ButtonLink>
              </div>
            </>
          )}
        </div>
      );
    }
  }

  return (
    <div className="min-h-dvh px-4 py-6 sm:px-8">
      <Link href="/"><Logo /></Link>
      <div className="mx-auto max-w-[520px] py-16">
        <h1 className="mb-6 text-[26px] font-bold tracking-tight text-navy-900">{t.invite.title}</h1>
        <Card className="p-6">{content}</Card>
      </div>
    </div>
  );
}
