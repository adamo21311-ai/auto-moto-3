import "server-only";

/**
 * Demo providers return sample data. They are refused in production unless explicitly allowed
 * (ALLOW_DEMO_PROVIDERS=true, e.g. for a staging or demo deployment), so a real customer never
 * sees invented characteristics.
 */
export function demoProvidersAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_DEMO_PROVIDERS === "true";
}
