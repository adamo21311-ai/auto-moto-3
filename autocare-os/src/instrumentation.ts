import type { Instrumentation } from "next";

// Every uncaught server error (pages, server actions, route handlers) lands in the technical error log.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("@/lib/monitoring");
  await logError(`next:${context.routeType}`, error, { path: request.path, digest: (error as { digest?: string }).digest ?? null, details: { method: request.method, route: context.routePath } });
};
