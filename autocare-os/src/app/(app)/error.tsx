"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { useI18n } from "@/i18n/client";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto flex max-w-[520px] flex-col gap-4 py-16">
      <Notice tone="danger">{t.errors.generic}</Notice>
      <div><Button variant="secondary" onClick={reset}>{t.common.confirm}</Button></div>
    </div>
  );
}
