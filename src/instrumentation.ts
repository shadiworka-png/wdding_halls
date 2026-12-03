import type { Instrumentation } from "next";
import { reportError } from "@/server/observability/errors";

/** Next.js calls this for every uncaught error in a page, route, action or middleware. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  await reportError(error, {
    method: request.method,
    // Path only: query strings can carry personal data.
    path: request.path.split("?")[0],
    routerKind: context.routerKind,
    routePath: context.routePath,
    routeType: context.routeType,
  });
};
