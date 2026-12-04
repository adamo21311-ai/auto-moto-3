"use client";

import { CreditCard } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/feedback";
import { choosePlan, openPortal } from "./actions";

export function PlanButton({ planId, interval = "month", label, variant, disabled }: { planId: string; interval?: "month" | "year"; label: string; variant: "primary" | "secondary"; disabled?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Button className="w-full" variant={variant} disabled={disabled || pending} onClick={() => start(async () => { setError(null); const r = await choosePlan(planId, interval); if (r?.error) setError(r.error); })}>
        {pending ? <Spinner /> : null}{label}
      </Button>
      {error ? <p role="alert" className="text-[13px] text-danger-700">{error}</p> : null}
    </div>
  );
}

export function PortalButton({ label }: { label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Button variant="secondary" disabled={pending} onClick={() => start(async () => { setError(null); const r = await openPortal(); if (r?.error) setError(r.error); })}>
        {pending ? <Spinner /> : <CreditCard className="h-4 w-4" />}{label}
      </Button>
      {error ? <p role="alert" className="text-[13px] text-danger-700">{error}</p> : null}
    </div>
  );
}
