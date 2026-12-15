import { describe, expect, test } from "bun:test";
import {
  buildReport,
  hashInstallId,
  ingestEnvelope,
  ingestLimits,
  parseEvents,
  prefixed,
  scrubText,
  submissionReport,
  summarizeLog,
  updateReport,
  uuidV7Pattern,
  uuidv7,
} from "../src/index.ts";

const now = Date.parse("2026-12-03T12:00:00Z");
const fingerprint = "a".repeat(64);

describe("ids", () => {
  test("uuidv7 encodes time and version", () => {
    const id = uuidv7(now, new Uint8Array(10).fill(0xff));
    expect(id).toMatch(uuidV7Pattern);
    expect(Number.parseInt(id.replaceAll("-", "").slice(0, 12), 16)).toBe(now);
    expect(new Set(Array.from({ length: 50 }, () => uuidv7())).size).toBe(50);
  });

  test("prefixed ids use the prefix and base36", () => {
    expect(prefixed("nct_", 32)).toMatch(/^nct_[0-9a-z]{32}$/);
  });
});

describe("reports", () => {
  const started = "2026-12-03T11:00:00.000Z";

  test("a failed build without artifact or runtime is valid", () => {
    const parsed = buildReport.parse({
      schema: 1,
      buildId: uuidv7(now),
      appId: "com.example.nitroui",
      platform: "ios",
      profile: "production",
      distribution: "store",
      status: "failed",
      phases: [{ name: "build", status: "failed", startedAt: started, finishedAt: started }],
      error: { code: "COMMAND", message: "xcodebuild exited with 65" },
      tool: { name: "nitro-ship", version: "0.1.0" },
      startedAt: started,
      finishedAt: started,
    });
    expect(parsed.runtime).toBeUndefined();
    expect(parsed.artifact).toBeUndefined();
  });

  test("rejects unknown platforms, bad fingerprints and multi-line errors", () => {
    const base = {
      schema: 1,
      buildId: uuidv7(now),
      appId: "dev.example",
      platform: "ios",
      profile: "production",
      distribution: "store",
      status: "succeeded",
      tool: { name: "nitro-ship", version: "0.1.0" },
      startedAt: started,
    };
    expect(buildReport.safeParse({ ...base, platform: "web" }).success).toBe(false);
    expect(
      buildReport.safeParse({
        ...base,
        runtime: { runtimeFingerprint: "abc", frameworkId: "x", hbcVersion: 96, descriptorSource: "descriptor" },
      }).success,
    ).toBe(false);
    expect(buildReport.safeParse({ ...base, error: { code: "X", message: "a\nb" } }).success).toBe(false);
  });

  test("submission and update reports", () => {
    expect(
      submissionReport.parse({
        schema: 1,
        submissionId: uuidv7(now),
        buildId: uuidv7(now),
        store: "app-store-connect",
        status: "available_to_testers",
        storeUrl: "https://appstoreconnect.apple.com/apps/1/testflight/ios",
        startedAt: started,
      }).attempt,
    ).toBe(1);
    expect(
      submissionReport.safeParse({
        schema: 1,
        submissionId: uuidv7(now),
        buildId: uuidv7(now),
        store: "google-play",
        status: "uploaded",
        storeUrl: "http://insecure.example",
        startedAt: started,
      }).success,
    ).toBe(false);
    expect(
      updateReport.parse({
        schema: 1,
        updateId: uuidv7(now),
        appId: "dev.example",
        platform: "android",
        channel: "production",
        sequence: 3,
        rollout: 5,
        runtimeFingerprint: fingerprint,
        bundle: { sha256: fingerprint, size: 1000 },
        rollbackTo: "embedded",
        publishedAt: started,
      }).rollbackTo,
    ).toBe("embedded");
  });
});

describe("events", () => {
  const session = uuidv7(now);
  const event = (overrides: Record<string, unknown> = {}) => ({
    eventId: uuidv7(now),
    sessionId: session,
    type: "ota_ready",
    at: new Date(now).toISOString(),
    updateId: uuidv7(now),
    ...overrides,
  });

  test("envelope carries no free-form personal fields", () => {
    const envelope = {
      schema: 1,
      sdk: { name: "nitro-observe", version: "0.1.0" },
      app: { appId: "dev.example", platform: "ios", version: "1.0.0", buildNumber: "12", runtimeFingerprint: fingerprint },
      device: { osVersion: "26.5" },
      installId: crypto.randomUUID(),
      sentAt: new Date(now).toISOString(),
      events: [event()],
    };
    expect(ingestEnvelope.safeParse(envelope).success).toBe(true);
    const strict = ingestEnvelope.parse({ ...envelope, device: { osVersion: "26.5", name: "Ana’s iPhone" } });
    expect("name" in strict.device).toBe(false);
    expect(ingestEnvelope.safeParse({ ...envelope, device: { osVersion: "26.5.1 (23F)" } }).success).toBe(false);
    expect(
      ingestEnvelope.safeParse({ ...envelope, events: Array.from({ length: ingestLimits.maxEvents + 1 }, () => event()) })
        .success,
    ).toBe(false);
  });

  test("parseEvents drops invalid, stale, future and duplicate events", () => {
    const duplicate = event();
    const result = parseEvents(
      [
        event(),
        { ...event(), detail: "free text with an email@example.com" },
        event({ at: new Date(now - ingestLimits.maxAgeMs - 1).toISOString() }),
        event({ at: new Date(now + ingestLimits.maxFutureMs + 1).toISOString() }),
        duplicate,
        duplicate,
        event({ type: "session_started" }),
        event({ type: "session_started", updateId: undefined, bundle: { source: "embedded" } }),
        event({ type: "ota_ready", bundle: { source: "ota" } }),
      ],
      now,
    );
    expect(result.accepted.length).toBe(3);
    expect(result.rejected).toEqual([1, 2, 3, 5, 6, 8]);
  });
});

describe("privacy", () => {
  test("install hash is keyed by salt and app", async () => {
    const id = "0b9a2c7e-6a57-4c0b-9f1e-3d3c0b3b9d11";
    const a = await hashInstallId("salt-one-0123456789", "dev.example", id);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashInstallId("salt-one-0123456789", "dev.example", id.toUpperCase())).toBe(a);
    expect(await hashInstallId("salt-two-0123456789", "dev.example", id)).not.toBe(a);
    expect(await hashInstallId("salt-one-0123456789", "dev.other", id)).not.toBe(a);
    expect(hashInstallId("short", "dev.example", id)).rejects.toThrow();
  });

  test("scrubText removes tokens, e-mails, home paths and query strings", () => {
    const text =
      "token=abc123 nct_0123456789abcdefghij /Users/someone/app ana@example.com https://ota.example/v1?install=x Bearer xyz";
    const scrubbed = scrubText(text);
    expect(scrubbed).not.toContain("abc123");
    expect(scrubbed).not.toContain("0123456789abcdefghij");
    expect(scrubbed).not.toContain("someone");
    expect(scrubbed).not.toContain("ana@example.com");
    expect(scrubbed).not.toContain("install=x");
    expect(scrubbed).not.toContain("xyz");
  });

  test("summarizeLog keeps the tail within the byte budget", () => {
    const log = Array.from({ length: 2000 }, (_, index) => `line ${index}`).join("\n");
    const summary = summarizeLog(log, 1024);
    expect(new TextEncoder().encode(summary).byteLength).toBeLessThanOrEqual(1024);
    expect(summary.endsWith("line 1999")).toBe(true);
  });
});
