import type { Env } from "./http.ts";
import { syncAll } from "./ota-sync.ts";
import { applyRetention } from "./retention.ts";
import { handleApi } from "./router.ts";

/** The API alone, without the dashboard. Tests run this entry in Miniflare. */
export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleApi(request, env);
  },
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runScheduled(env));
  },
};

export async function runScheduled(env: Env): Promise<void> {
  await applyRetention(env);
  await syncAll(env);
}
