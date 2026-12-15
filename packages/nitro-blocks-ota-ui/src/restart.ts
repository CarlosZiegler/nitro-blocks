import type { OtaClient, OtaPolicy } from "./machine";

/**
 * Builds an `onRestart` handler that starts the staged update in this process with nitro-blocks-ota's
 * `applyNow()`. The native module reloads the JavaScript runtime and selects the update as a cold
 * start would, so it stays pending until `markReady` and its first screen.
 *
 * When the module accepts, this runtime is replaced moments later and the returned promise never
 * settles here. `restartTimeoutMs` bounds the wait if the host postpones the reload. When the module
 * refuses (nothing staged, a download writing, or no in-process reload in the host), the promise
 * resolves, the update stays staged and the provider reports `deferred`.
 */
export function applyUpdateNow(client: Pick<OtaClient, "applyNow">): OtaPolicy["onRestart"] {
  return () => {
    if (!client.applyNow?.()) return;
    return new Promise<void>(() => {});
  };
}
