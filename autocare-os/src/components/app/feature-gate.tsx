import { Lock } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
import { minPlanFor, type Feature } from "@/lib/features";

/** Shown in place of a module the current plan does not include (the database refuses the writes anyway). */
export function Upsell({ feature, t, compact }: { feature: Feature; t: Dictionary; compact?: boolean }) {
  const name = (t.billing.features as Record<string, string>)[feature] ?? feature;
  const body = fmt(t.upsell.body, { feature: name, plan: minPlanFor(feature) });
  if (compact) {
    return (
      <p className="flex items-center gap-2 text-[13.5px] text-mute">
        <Lock className="h-4 w-4 shrink-0" aria-hidden />{body}
        <a href="/billing" className="font-semibold text-electric-600 hover:underline">{t.upsell.cta}</a>
      </p>
    );
  }
  return (
    <Card className="mx-auto max-w-[620px] p-8 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-navy-100 text-navy-700"><Lock className="h-5 w-5" aria-hidden /></div>
      <h2 className="text-[18px] font-bold text-navy-900">{t.upsell.title}</h2>
      <p className="mt-2 text-[14.5px] text-ink-soft">{body}</p>
      <ButtonLink href="/billing" className="mt-5">{t.upsell.cta}</ButtonLink>
    </Card>
  );
}
