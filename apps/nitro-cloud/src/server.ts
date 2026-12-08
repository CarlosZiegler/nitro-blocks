import handler from "@tanstack/react-start/server-entry";
import type { Env } from "./api/http.ts";
import { handleApi, isApiPath } from "./api/router.ts";
import { runScheduled } from "./api/worker.ts";

/**
 * One Worker serves the APIs, MCP and the dashboard. The APIs do
 * not depend on React, so it stays testable and keeps answering if a page fails to render.
 */
export default {
  fetch(request: Request, env: Env): Promise<Response> | Response {
    const { pathname } = new URL(request.url);
    if (isApiPath(pathname)) return handleApi(request, env);
    return handler.fetch(request);
  },
  scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    ctx.waitUntil(runScheduled(env));
  },
};
