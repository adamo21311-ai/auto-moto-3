import type { Subscription } from "./types";

export function subscriptionActiveAt(sub: Pick<Subscription, "status" | "trial_ends_at" | "current_period_end">, now: Date): boolean {
  if (sub.status === "active") return true;
  if (sub.status === "trialing") return !sub.trial_ends_at || new Date(sub.trial_ends_at) > now;
  if (sub.status === "past_due") return !!sub.current_period_end && new Date(sub.current_period_end).getTime() > now.getTime() - 7 * 86400000;
  return false;
}
