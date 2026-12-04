"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Redirect used by layouts during client-side navigation: a layout-level redirect() inside an RSC
 * navigation can leave the screen blank in Next.js 15, so the browser is sent on from here instead.
 */
export function ClientRedirect({ to, label }: { to: string; label: string }) {
  const router = useRouter();
  useEffect(() => { router.replace(to); }, [router, to]);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas">
      <Link href={to} className="text-[14px] font-semibold text-electric-600">{label}</Link>
    </main>
  );
}
