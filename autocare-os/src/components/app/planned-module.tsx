import { Hammer } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/format";

type ModuleKey = "autoscan" | "maintenance" | "expenses" | "documents" | "assistant";

/** Honest placeholder for a roadmap module: no fake data, a clear phase label. */
export async function PlannedModule({ module, phase }: { module: ModuleKey; phase: number }) {
  const { t } = await getI18n();
  return (
    <div className="mx-auto max-w-[720px]">
      <Card className="p-8 text-center sm:p-12">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-navy-100 text-navy-700"><Hammer className="h-6 w-6" aria-hidden /></div>
        <Badge tone="info">{fmt(t.common.plannedPhase, { phase })}</Badge>
        <h1 className="mt-4 text-[24px] font-bold tracking-tight text-navy-900">{fmt(t.planned.title, { module: t.nav[module] })}</h1>
        <p className="mx-auto mt-3 max-w-[52ch] text-[15px] text-ink-soft">{t.planned.modules[module]}</p>
        <p className="mx-auto mt-3 max-w-[52ch] text-[13.5px] text-mute">{fmt(t.planned.body, { phase })}</p>
      </Card>
    </div>
  );
}
