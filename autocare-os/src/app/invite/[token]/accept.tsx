"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice, Spinner } from "@/components/ui/feedback";
import { useI18n } from "@/i18n/client";
import { acceptInvitation } from "@/app/onboarding/actions";

export function AcceptInvitation({ token }: { token: string }) {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button size="lg" disabled={pending} onClick={() => start(async () => { const r = await acceptInvitation(token); if (r?.error) setError(r.error); })}>
        {pending ? <Spinner /> : null}{t.invite.accept}
      </Button>
    </div>
  );
}
