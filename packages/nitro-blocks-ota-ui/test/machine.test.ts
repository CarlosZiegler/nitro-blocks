import { expect, test } from "bun:test";
import type { OtaConditions, OtaEvent, OtaStatus, OtaUpdate } from "nitro-blocks-ota";
import { createOtaMachine, type OtaClient, type OtaPolicy, type OtaUiEvent } from "../src/machine";
import { applyUpdateNow } from "../src/restart";

const release: OtaUpdate = {
  updateId: "release-a",
  sequence: 1,
  channel: "preview",
  metadataJson: JSON.stringify({ version: "1.2.3", changelog: { fixes: ["A fix", 3, "A fix"] } }),
};
const newer: OtaUpdate = {
  ...release,
  updateId: "release-b",
  sequence: 2,
  metadataJson: '{"critical":true}',
};
const pending = (update = release): OtaStatus => ({
  enabled: true,
  sequence: update.sequence,
  pendingUpdate: update,
});
const user = { source: "user", reason: "manual" } as const;
const agent = { source: "agent", reason: "manual" } as const;

function fixture(options: Partial<OtaPolicy> = {}) {
  let listener: ((event: OtaEvent) => void) | undefined;
  let checks = 0;
  let downloads = 0;
  let complete: ((value: OtaUpdate | undefined) => void) | undefined;
  const events: OtaUiEvent[] = [];
  let status: OtaStatus = { enabled: true, sequence: 0 };
  let candidate: OtaUpdate | undefined = release;
  let checkError: Error | undefined;
  let conditions: OtaConditions = {};
  const client: OtaClient = {
    async check() {
      checks++;
      if (checkError) throw checkError;
      return candidate;
    },
    downloadAndStage() {
      downloads++;
      return new Promise((resolve) => {
        complete = resolve;
      });
    },
    getStatus: () => status,
    getConditions: () => conditions,
    addListener(callback) {
      listener = callback;
      return 0;
    },
    removeListener() {
      listener = undefined;
    },
  };
  const machine = createOtaMachine(
    () => client,
    () => ({
      onRestart(update) {
        status = { enabled: true, sequence: update.sequence, launchUpdateId: update.updateId };
      },
      ...options,
      onEvent: (event) => events.push(event),
    }),
  );
  return {
    machine,
    events,
    client,
    counters: () => [checks, downloads],
    emit: (event: OtaEvent) => listener?.(event),
    stage(update: OtaUpdate) {
      status = pending(update);
      complete?.(update);
    },
    completeDownload(update?: OtaUpdate) {
      complete?.(update);
    },
    setStatus(next: OtaStatus) {
      status = next;
    },
    setCandidate(update?: OtaUpdate) {
      candidate = update;
    },
    setConditions(next: OtaConditions) {
      conditions = next;
    },
    setCheckError(error?: Error) {
      checkError = error;
    },
  };
}

const settle = () => Bun.sleep(0);

test("checks asynchronously, filters transfer events and restarts a staged release", async () => {
  const { machine, emit, stage, events } = fixture();
  expect(machine.getSnapshot().phase).toBe("idle");
  machine.start();
  expect(machine.getSnapshot().phase).toBe("checking");
  await settle();
  expect(machine.getSnapshot()).toMatchObject({
    phase: "available",
    update: { version: "1.2.3", changelog: { fixes: ["A fix"] } },
  });
  expect(machine.download(agent)).toBe("accepted");
  expect(machine.download(agent)).toBe("refused");
  emit({ type: "downloadProgress", updateId: "another-release", progress: 0.9 });
  expect(machine.getSnapshot().progress).toBeUndefined();
  emit({ type: "downloadProgress", updateId: release.updateId, progress: 0.5 });
  emit({ type: "downloadProgress", updateId: release.updateId, progress: 0.2 });
  expect(machine.getSnapshot()).toMatchObject({ phase: "downloading", progress: 0.5 });
  stage(release);
  await settle();
  expect(machine.getSnapshot().phase).toBe("ready");
  expect(machine.restart(agent)).toBe("accepted");
  expect(machine.getSnapshot().phase).toBe("applying");
  await settle();
  expect(machine.getSnapshot()).toMatchObject({
    phase: "upToDate",
    status: { launchUpdateId: release.updateId },
    lastApplied: { updateId: release.updateId, rollback: false },
  });
  expect(events).toContainEqual({
    action: "download",
    outcome: "started",
    ...agent,
    updateId: release.updateId,
  });
  expect(events[0]).toMatchObject({ action: "check", source: "api", reason: "launch" });
  machine.stop();
});

test("defers on platform constraints and throttles foreground checks", async () => {
  const { machine, emit, setConditions, counters, events } = fixture();
  setConditions({ metered: true });
  machine.start();
  expect(counters()).toEqual([0, 0]);
  expect(events[0]).toMatchObject({
    outcome: "deferred",
    reason: "launch",
    restriction: "metered",
  });
  setConditions({});
  emit({ type: "foreground" });
  await settle();
  emit({ type: "foreground" });
  expect(counters()).toEqual([1, 0]);
  setConditions({ lowPower: true });
  expect(machine.download()).toBe("refused");
  expect(machine.getSnapshot()).toMatchObject({ phase: "available", restriction: "lowPower" });
  expect(counters()).toEqual([1, 0]);
  machine.stop();
});

test("keeps dismissal scoped to an update and refuses critical dismissal", async () => {
  const { machine, setCandidate } = fixture();
  machine.start();
  await settle();
  expect(machine.dismiss({ source: "user", reason: "manual" })).toBe("accepted");
  machine.check();
  await settle();
  expect(machine.getSnapshot().dismissed).toBe(true);
  setCandidate({ ...release, updateId: "release-b", metadataJson: '{"critical":true}' });
  machine.check();
  await settle();
  expect(machine.getSnapshot()).toMatchObject({ critical: true, dismissed: false });
  expect(machine.dismiss()).toBe("refused");
  machine.stop();
});

test("restores pending details and keeps checks available after a restart failure", async () => {
  const { machine, setStatus, counters, events } = fixture({
    onRestart: async () => {
      throw new Error("Restart failed");
    },
  });
  setStatus(pending());
  machine.start();
  await settle();
  expect(machine.getSnapshot()).toMatchObject({ phase: "ready", update: { version: "1.2.3" } });
  expect(counters()).toEqual([1, 0]);
  machine.restart();
  await settle();
  expect(machine.getSnapshot()).toMatchObject({ phase: "error", failure: "restart" });
  expect(machine.restart({ source: "user", reason: "retry" })).toBe("accepted");
  await settle();
  expect(events.at(-1)).toMatchObject({ action: "restart", outcome: "failed", reason: "retry" });
  expect(machine.check()).toBe("accepted");
  await settle();
  expect(machine.getSnapshot()).toMatchObject({ phase: "ready", failure: undefined });
  machine.stop();
});

test("returns to ready when restart hands off to a close-and-reopen prompt", async () => {
  const { machine, setStatus, events } = fixture({ checkOnLaunch: false, onRestart() {} });
  setStatus(pending(newer));
  machine.start();
  expect(machine.restart()).toBe("accepted");
  await settle();
  expect(machine.getSnapshot()).toMatchObject({ phase: "ready", restartDeferred: true });
  expect(events.at(-1)).toMatchObject({ action: "restart", outcome: "deferred" });
  expect(machine.dismiss(user)).toBe("accepted");
  machine.stop();
});

test("times out a hanging restart and ignores a late completion", async () => {
  let finish: (() => void) | undefined;
  const { machine, setStatus, events } = fixture({
    checkOnLaunch: false,
    restartTimeoutMs: 5,
    onRestart: () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  });
  setStatus(pending());
  machine.start();
  machine.restart();
  expect(machine.getSnapshot().phase).toBe("applying");
  await Bun.sleep(20);
  expect(machine.getSnapshot().phase).toBe("ready");
  expect(events.at(-1)).toMatchObject({
    outcome: "deferred",
    error: new Error("The OTA restart handler timed out."),
  });
  finish?.();
  await settle();
  expect(events).toHaveLength(2);
  expect(machine.check()).toBe("accepted");
  await settle();
  machine.stop();
});

test("reports a missing restart handler and still accepts checks", async () => {
  const { machine, setStatus, events } = fixture({
    checkOnLaunch: false,
    onRestart: undefined,
  });
  setStatus(pending());
  machine.start();
  expect(machine.restart()).toBe("accepted");
  expect(machine.getSnapshot()).toMatchObject({ phase: "error", failure: "restart" });
  expect(events.at(-1)).toMatchObject({
    outcome: "failed",
    error: new Error("OTA restart requires an onRestart handler."),
  });
  expect(machine.check()).toBe("accepted");
  await settle();
  machine.stop();
});

test("metering defers automatic requests and permits manual and agent operations", async () => {
  const { machine, setConditions, emit, counters, stage } = fixture({
    allowMetered: false,
    checkIntervalMs: 0,
  });
  setConditions({ metered: true });
  machine.start();
  expect(machine.getSnapshot().restriction).toBe("metered");
  expect(machine.check(user)).toBe("accepted");
  await settle();
  expect(machine.getSnapshot()).toMatchObject({ phase: "available", restriction: undefined });
  emit({ type: "foreground" });
  expect(machine.getSnapshot().restriction).toBe("metered");
  expect(machine.download({ source: "api", reason: "foreground" })).toBe("refused");
  expect(machine.check(agent)).toBe("accepted");
  await settle();
  expect(machine.download({ ...agent, reason: "retry" })).toBe("accepted");
  stage(release);
  await settle();
  expect(counters()).toEqual([2, 1]);
  machine.stop();
});

test("a required prompt can be dismissed while restricted or after failing and returns on foreground", async () => {
  const { machine, client, emit, setCandidate, setConditions } = fixture({ checkIntervalMs: 0 });
  setCandidate(newer);
  machine.start();
  await settle();
  expect(machine.dismiss()).toBe("refused");
  setConditions({ metered: true });
  emit({ type: "foreground" });
  expect(machine.dismiss()).toBe("accepted");
  expect(machine.getSnapshot().dismissed).toBe(true);
  emit({ type: "foreground" });
  expect(machine.getSnapshot()).toMatchObject({ dismissed: false, restriction: "metered" });
  client.downloadAndStage = async () => {
    throw new Error("Download failed.");
  };
  expect(machine.download(user)).toBe("accepted");
  await settle();
  expect(machine.getSnapshot()).toMatchObject({ phase: "error", failure: "download" });
  expect(machine.dismiss(agent)).toBe("accepted");
  emit({ type: "foreground" });
  expect(machine.getSnapshot().dismissed).toBe(false);
  machine.stop();
});

test("foreground restores a dismissed required prompt even with automatic checks disabled", () => {
  const { machine, emit, setStatus } = fixture({
    checkOnLaunch: false,
    checkOnForeground: false,
    onRestart() {
      throw new Error("Restart failed.");
    },
  });
  setStatus(pending(newer));
  machine.start();
  machine.restart();
  expect(machine.dismiss()).toBe("accepted");
  emit({ type: "foreground" });
  expect(machine.getSnapshot()).toMatchObject({ phase: "error", dismissed: false, critical: true });
  machine.stop();
});

test("checks from ready and surfaces only a candidate newer than the pending release", async () => {
  const { machine, emit, setStatus, setCandidate, counters } = fixture({ checkIntervalMs: 0 });
  setStatus(pending());
  machine.start();
  await settle();
  expect(counters()).toEqual([1, 0]);
  expect(machine.getSnapshot().phase).toBe("ready");
  setCandidate(newer);
  emit({ type: "foreground" });
  await settle();
  expect(machine.getSnapshot()).toMatchObject({
    phase: "available",
    update: { updateId: newer.updateId },
    critical: true,
    dismissed: false,
  });
  machine.stop();
});

test("reconciles a newer pending release before trusting the completed download", async () => {
  const { machine, setStatus, completeDownload, events } = fixture();
  machine.start();
  await settle();
  machine.download();
  setStatus(pending(newer));
  completeDownload(release);
  await settle();
  expect(machine.getSnapshot()).toMatchObject({
    phase: "ready",
    update: { updateId: newer.updateId },
  });
  expect(events.at(-1)).toMatchObject({
    action: "download",
    outcome: "succeeded",
    updateId: newer.updateId,
  });
  machine.stop();
});

test("reconciles a newer pending release when native staging loses a race", async () => {
  const { machine, client, setStatus } = fixture();
  client.downloadAndStage = async () => {
    setStatus(pending(newer));
    throw new Error("Replay");
  };
  machine.start();
  await settle();
  machine.download();
  await settle();
  expect(machine.getSnapshot()).toMatchObject({
    phase: "ready",
    update: { updateId: newer.updateId },
  });
  machine.stop();
});

test("accepts a newer completed download when native status has not caught up", async () => {
  const { machine, setStatus, completeDownload } = fixture();
  machine.start();
  await settle();
  machine.download();
  setStatus(pending());
  completeDownload(newer);
  await settle();
  expect(machine.getSnapshot()).toMatchObject({
    phase: "ready",
    update: { updateId: newer.updateId },
  });
  machine.stop();
});

test("a failed automatic check preserves availability and the next download refreshes the candidate", async () => {
  const { machine, emit, setCheckError, events, counters, stage } = fixture({ checkIntervalMs: 0 });
  machine.start();
  await settle();
  setCheckError(new Error("Offline"));
  emit({ type: "foreground" });
  await settle();
  expect(machine.getSnapshot()).toMatchObject({
    phase: "available",
    failure: undefined,
    update: { updateId: release.updateId },
  });
  expect(events.at(-1)).toMatchObject({ action: "check", outcome: "failed", reason: "foreground" });
  setCheckError();
  expect(machine.download(user)).toBe("accepted");
  await settle();
  expect(counters()).toEqual([3, 1]);
  stage(release);
  await settle();
  expect(machine.getSnapshot().phase).toBe("ready");
  machine.stop();
});

function reloadFixture(applyNow: () => boolean, options: Partial<OtaPolicy> = {}) {
  const calls: string[] = [];
  const native = {
    applyNow() {
      calls.push("applyNow");
      return applyNow();
    },
  };
  const harness = fixture({ checkOnLaunch: false, onRestart: applyUpdateNow(native), ...options });
  harness.setStatus(pending());
  harness.machine.start();
  return { ...harness, calls };
}

test("applyNow keeps the prompt applying while the native reload replaces the runtime", async () => {
  const { machine, events, calls } = reloadFixture(() => true, { restartTimeoutMs: 1_000 });
  expect(machine.restart(user)).toBe("accepted");
  expect(calls).toEqual(["applyNow"]);
  await Bun.sleep(20);
  expect(machine.getSnapshot()).toMatchObject({ phase: "applying", restartDeferred: undefined });
  expect(machine.restart(user)).toBe("refused");
  expect(machine.check()).toBe("refused");
  expect(events.map(({ action, outcome }) => `${action}:${outcome}`)).toEqual(["restart:started"]);
  machine.stop();
});

test("applyNow that never reloads falls back to ready after the restart timeout", async () => {
  const { machine, events } = reloadFixture(() => true, { restartTimeoutMs: 5 });
  machine.restart(user);
  await Bun.sleep(20);
  expect(machine.getSnapshot()).toMatchObject({ phase: "ready", restartDeferred: true });
  expect(events.at(-1)).toMatchObject({ action: "restart", outcome: "deferred" });
  machine.stop();
});

test("a refused applyNow defers without a failure and keeps the staged release", async () => {
  const { machine, events, calls } = reloadFixture(() => false);
  machine.restart(user);
  await settle();
  expect(calls).toEqual(["applyNow"]);
  expect(machine.getSnapshot()).toMatchObject({
    phase: "ready",
    restartDeferred: true,
    failure: undefined,
    update: { updateId: release.updateId },
  });
  expect(events.at(-1)).toMatchObject({ action: "restart", outcome: "deferred", ...user });
  expect(machine.restart(user)).toBe("accepted");
  machine.stop();
});

test("a native applyNow error fails the restart and a client without applyNow defers", async () => {
  const failing = reloadFixture(() => {
    throw new Error("Reload unavailable");
  });
  failing.machine.restart(user);
  await settle();
  expect(failing.machine.getSnapshot()).toMatchObject({ phase: "error", failure: "restart" });
  expect(failing.events.at(-1)).toMatchObject({ outcome: "failed", error: new Error("Reload unavailable") });
  failing.machine.stop();

  const legacy = fixture({ checkOnLaunch: false, onRestart: applyUpdateNow({}) });
  legacy.setStatus(pending());
  legacy.machine.start();
  legacy.machine.restart(user);
  await settle();
  expect(legacy.machine.getSnapshot()).toMatchObject({ phase: "ready", restartDeferred: true });
  legacy.machine.stop();
});

test("applyNow is not called unless a staged release is ready", () => {
  const calls: string[] = [];
  const native = { applyNow: () => calls.push("applyNow") > 0 };
  const { machine } = fixture({ checkOnLaunch: false, onRestart: applyUpdateNow(native) });
  machine.start();
  expect(machine.getSnapshot().phase).toBe("idle");
  expect(machine.restart(user)).toBe("refused");
  expect(calls).toEqual([]);
  machine.stop();
});
