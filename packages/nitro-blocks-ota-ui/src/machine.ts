import type { OtaConditions, OtaEvent, OtaStatus, OtaUpdate } from "nitro-blocks-ota";
import type { ActionSource } from "nitro-blocks/core";
import { readRelease, type OtaRelease } from "./release";

export interface OtaClient {
  check(): Promise<OtaUpdate | undefined>;
  downloadAndStage(): Promise<OtaUpdate | undefined>;
  getStatus(): OtaStatus;
  getConditions?(): OtaConditions;
  markReady?(updateId: string): boolean;
  /** Reloads the JavaScript runtime in process to start the staged update. See `applyUpdateNow`. */
  applyNow?(): boolean;
  addListener(listener: (event: OtaEvent) => void): number;
  removeListener(subscription: number): void;
}

export type OtaPhase =
  "idle" | "checking" | "available" | "downloading" | "ready" | "applying" | "error" | "upToDate";
export type OtaAction = "check" | "download" | "restart" | "dismiss";
export type OtaReason = "manual" | "launch" | "foreground" | "retry";
export type OtaRestriction = "metered" | "lowPower";
export type OtaActionResult = "accepted" | "refused";
export type OtaActionDetails = { source: ActionSource; reason: OtaReason };

export interface OtaUiEvent extends OtaActionDetails {
  action: OtaAction;
  outcome: "started" | "succeeded" | "failed" | "deferred";
  updateId?: string;
  restriction?: OtaRestriction;
  error?: unknown;
}

export interface OtaUpdateState {
  phase: OtaPhase;
  status?: OtaStatus;
  update?: OtaRelease;
  /** Downloaded fraction from 0 to 1, when the client reports it. */
  progress?: number;
  failure?: Exclude<OtaAction, "dismiss">;
  restriction?: OtaRestriction;
  restartDeferred?: boolean;
  /** A restart that completed without replacing the current JavaScript runtime. */
  lastApplied?: { updateId: string; rollback: boolean };
  dismissed: boolean;
  critical: boolean;
}

export interface OtaPolicy {
  checkOnLaunch?: boolean;
  checkOnForeground?: boolean;
  checkIntervalMs?: number;
  allowMetered?: boolean;
  allowLowPower?: boolean;
  enforceCritical?: boolean;
  /** Maximum wait for the restart handler, in milliseconds. Defaults to 10 seconds. */
  restartTimeoutMs?: number;
  /** Enable when mounting the provider marks the completion of your JavaScript bootstrap. */
  markReadyOnMount?: boolean;
  onRestart(update: OtaRelease, details: OtaActionDetails): void | Promise<void>;
  onEvent?(event: OtaUiEvent): void;
}

const initial: OtaUpdateState = { phase: "idle", dismissed: false, critical: false };
const manual: OtaActionDetails = { source: "api", reason: "manual" };
const isAutomatic = ({ reason }: OtaActionDetails) =>
  reason === "launch" || reason === "foreground";
const isBusy = (phase: OtaPhase) =>
  phase === "checking" || phase === "downloading" || phase === "applying";

export function canDismissUpdate(state: OtaUpdateState): boolean {
  return (
    !!state.update &&
    !state.dismissed &&
    state.phase !== "applying" &&
    (!state.critical ||
      !!(state.failure || state.restriction || state.restartDeferred) ||
      state.status?.enabled === false)
  );
}

export function createOtaMachine(getClient: () => OtaClient, policy: () => OtaPolicy) {
  let state = initial;
  let dismissal: { id: string; critical: boolean } | undefined;
  let needsDownloadCheck = false;
  let lastCheck = -Infinity;
  let client: OtaClient | undefined;
  let subscription: number | undefined;
  let started = false;
  const listeners = new Set<() => void>();

  function publish(next: OtaUpdateState) {
    const critical = next.update?.critical === true && policy().enforceCritical !== false;
    state = {
      ...next,
      critical,
      restartDeferred:
        next.update?.updateId === state.update?.updateId ? next.restartDeferred : undefined,
      dismissed:
        !!next.update && next.update.updateId === dismissal?.id && critical === dismissal.critical,
    };
    for (const notify of listeners) notify();
  }

  function report(
    action: OtaAction,
    outcome: OtaUiEvent["outcome"],
    details: OtaActionDetails,
    extra?: Partial<OtaUiEvent>,
  ) {
    try {
      policy().onEvent?.({
        action,
        outcome,
        ...details,
        updateId: state.update?.updateId,
        ...extra,
      });
    } catch (error) {
      console.error("An OTA update event handler threw.", error);
    }
  }

  function fail(action: Exclude<OtaAction, "dismiss">, details: OtaActionDetails, error: unknown) {
    publish({
      ...state,
      phase: "error",
      failure: action,
      progress: undefined,
      restriction: undefined,
    });
    report(action, "failed", details, { error });
  }

  function restriction(details: OtaActionDetails): OtaRestriction | undefined {
    const conditions = client?.getConditions?.();
    const settings = policy();
    if (conditions?.lowPower && !settings.allowLowPower) return "lowPower";
    if (isAutomatic(details) && conditions?.metered && !settings.allowMetered) return "metered";
  }

  function deferIfRestricted(action: "check" | "download", details: OtaActionDetails) {
    const blocked = restriction(details);
    if (!blocked) return false;
    if (state.restriction !== blocked) publish({ ...state, restriction: blocked });
    report(action, "deferred", details, { restriction: blocked });
    return true;
  }

  function pending(status: OtaStatus) {
    if (status.pendingUpdate) return readRelease(status.pendingUpdate);
    const id = status.stagedUpdateId;
    if (id && id !== status.launchUpdateId)
      return readRelease({ updateId: id, sequence: status.sequence, channel: status.channel });
  }

  function check(details = manual): OtaActionResult {
    if (!client || state.status?.enabled === false || isBusy(state.phase)) return "refused";
    const automatic = isAutomatic(details);
    if (automatic && Date.now() - lastCheck < (policy().checkIntervalMs ?? 5 * 60_000))
      return "refused";
    const active = client;
    const previous = state;
    function checkFailed(error: unknown) {
      if (automatic) {
        // The native check clears its cached candidate before fetching. Revalidate on explicit download.
        if (previous.phase === "available" || previous.failure === "download")
          needsDownloadCheck = true;
        publish({ ...previous, restriction: undefined });
        report("check", "failed", details, { error });
      } else {
        fail("check", details, error);
      }
    }
    try {
      if (deferIfRestricted("check", details)) return "refused";
    } catch (error) {
      checkFailed(error);
      return "refused";
    }
    lastCheck = Date.now();
    publish({
      ...state,
      phase: "checking",
      failure: undefined,
      restriction: undefined,
      progress: undefined,
    });
    report("check", "started", details);
    void (async () => {
      try {
        const update = await active.check();
        const status = active.getStatus();
        const staged = pending(status);
        const available = update && (!staged || update.sequence > staged.sequence);
        needsDownloadCheck = false;
        publish({
          ...state,
          status,
          phase: available ? "available" : staged ? "ready" : "upToDate",
          update: available ? readRelease(update) : staged,
        });
        report("check", "succeeded", details);
      } catch (error) {
        checkFailed(error);
      }
    })();
    return "accepted";
  }

  function download(details = manual): OtaActionResult {
    if (!client || !state.update || (state.phase !== "available" && state.failure !== "download"))
      return "refused";
    const active = client;
    const expected = state.update;
    const matchesDownload = (release: OtaRelease) =>
      release.updateId === expected.updateId || release.sequence > expected.sequence;
    try {
      if (deferIfRestricted("download", details)) return "refused";
    } catch (error) {
      fail("download", details, error);
      return "refused";
    }
    dismissal = undefined;
    publish({
      ...state,
      phase: "downloading",
      failure: undefined,
      restriction: undefined,
      progress: undefined,
    });
    report("download", "started", details);
    void (async () => {
      function ready(status: OtaStatus, staged: OtaRelease) {
        publish({ ...state, phase: "ready", status, update: staged, progress: undefined });
        report("download", "succeeded", details);
      }

      try {
        const candidate = needsDownloadCheck ? await active.check() : expected;
        needsDownloadCheck = false;
        if (candidate && candidate.updateId !== expected.updateId) {
          publish({ ...state, update: readRelease(candidate) });
        }
        const update = candidate && (await active.downloadAndStage());
        const status = active.getStatus();
        const staged = pending(status);
        const result =
          staged && (!update || staged.sequence >= update.sequence)
            ? staged
            : update && readRelease(update);
        if (result && matchesDownload(result)) {
          ready(status, result);
        } else {
          publish({
            ...state,
            phase: "error",
            failure: "check",
            status,
            update: staged,
            progress: undefined,
          });
          report("download", "failed", details, { updateId: expected.updateId });
        }
      } catch (error) {
        // A concurrent client can advance the sequence while the native download is in flight.
        try {
          const status = active.getStatus();
          const staged = pending(status);
          if (staged && matchesDownload(staged)) {
            ready(status, staged);
            return;
          }
        } catch {
          // Preserve the original download error if status is unavailable.
        }
        fail("download", details, error);
      }
    })();
    return "accepted";
  }

  function restart(details = manual): OtaActionResult {
    const update = state.update;
    if (!client || !update || (state.phase !== "ready" && state.failure !== "restart"))
      return "refused";
    const active = client;
    publish({
      ...state,
      phase: "applying",
      failure: undefined,
      restriction: undefined,
      restartDeferred: undefined,
    });
    report("restart", "started", details);
    void (async () => {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        const { onRestart, restartTimeoutMs } = policy();
        if (typeof onRestart !== "function")
          throw new Error("OTA restart requires an onRestart handler.");
        const limit =
          restartTimeoutMs && Number.isFinite(restartTimeoutMs) && restartTimeoutMs > 0
            ? restartTimeoutMs
            : 10_000;
        const expired = new Promise<Error>((resolve) => {
          timeout = setTimeout(
            () => resolve(new Error("The OTA restart handler timed out.")),
            limit,
          );
        });
        const timeoutError = await Promise.race([onRestart(update, details), expired]);
        const status = active.getStatus();
        const staged = pending(status);
        if (staged) {
          publish({ ...state, status, update: staged, phase: "ready", restartDeferred: true });
          report("restart", "deferred", details, {
            updateId: update.updateId,
            ...(timeoutError && { error: timeoutError }),
          });
        } else {
          publish({
            ...initial,
            status,
            phase: "upToDate",
            lastApplied: { updateId: update.updateId, rollback: !!update.rollbackTo },
          });
          report("restart", "succeeded", details, { updateId: update.updateId });
        }
      } catch (error) {
        fail("restart", details, error);
      } finally {
        if (timeout !== undefined) clearTimeout(timeout);
      }
    })();
    return "accepted";
  }

  function dismiss(details = manual): OtaActionResult {
    if (!state.update || !canDismissUpdate(state)) return "refused";
    dismissal = { id: state.update.updateId, critical: state.critical };
    publish(state);
    report("dismiss", "succeeded", details);
    return "accepted";
  }

  function receive(event: OtaEvent) {
    if (event.type === "staged" && client && !isBusy(state.phase)) {
      try {
        const status = client.getStatus();
        const update = pending(status);
        if (update) publish({ ...initial, status, update, phase: "ready" });
      } catch {
        // The next check can reconcile the native status.
      }
    }
    if (event.type === "foreground") {
      if (dismissal?.critical) {
        dismissal = undefined;
        publish(state);
      }
      if (policy().checkOnForeground !== false) check({ source: "api", reason: "foreground" });
    }
    if (
      event.type !== "downloadProgress" ||
      state.phase !== "downloading" ||
      event.updateId !== state.update?.updateId ||
      !Number.isFinite(event.progress)
    )
      return;
    const progress = Math.min(1, Math.max(0, event.progress!));
    if (progress > (state.progress ?? -1)) publish({ ...state, progress });
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start() {
      if (subscription !== undefined) return;
      const details: OtaActionDetails = { source: "api", reason: "launch" };
      try {
        client ??= getClient();
        subscription = client.addListener(receive);
        if (started) return;
        started = true;
        const status = client.getStatus();
        const update = pending(status);
        publish({ ...state, phase: update ? "ready" : "idle", status, update });
        if (status.launchUpdateId && policy().markReadyOnMount)
          client.markReady?.(status.launchUpdateId);
        if (policy().checkOnLaunch !== false) check(details);
      } catch (error) {
        fail("check", details, error);
      }
    },
    stop() {
      if (subscription === undefined) return;
      client?.removeListener(subscription);
      subscription = undefined;
    },
    refreshCriticalPolicy() {
      const critical = state.update?.critical === true && policy().enforceCritical !== false;
      if (critical !== state.critical) publish(state);
    },
    check,
    download,
    restart,
    dismiss,
  };
}
