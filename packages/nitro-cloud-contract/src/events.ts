import { z } from "zod";
import { crashReport, deviceModel, type CrashReport } from "./crashes.ts";
import { appId, channel, installId, platform, sha256, uuidV7 } from "./ids.ts";

/**
 * Version of the device → Cloud event envelope. Bump on a breaking change.
 *
 * - 1: launch and OTA health events.
 * - 2: adds `device.model` and the `crash` event. The Cloud still accepts version 1 envelopes.
 */
export const eventSchemaVersion = 2;
export const acceptedEventSchemas = [1, 2] as const;

/** A batch holds at most this many events and this many bytes of JSON. */
export const ingestLimits = {
  maxEvents: 100,
  maxBytes: 64 * 1024,
  /** Events older than the device queue's own cap (seven days) plus a day of slack are dropped. */
  maxAgeMs: 8 * 24 * 60 * 60 * 1000,
  /** Device clocks drift; an event more than one hour in the future is dropped. */
  maxFutureMs: 60 * 60 * 1000,
  /** Crash events after this many in one batch are rejected. */
  maxCrashesPerBatch: 10,
} as const;

/**
 * Event types recorded by the native host, before and after JavaScript starts.
 *
 * - `session_started`: the process selected a bundle. Carries `bundle`.
 * - `ota_offered`: a verified manifest was offered by the update server.
 * - `ota_staged`: the offered bundle was downloaded, verified and staged for the next start.
 * - `ota_executed`: the process launched an OTA bundle (`attempt` counts tries without confirmation).
 * - `ota_ready`: the launched update confirmed bootstrap (markReady + first screen).
 * - `ota_rejected`: a manifest or bundle was refused; `detail` says why.
 * - `ota_rolled_back`: a launched update was quarantined (`attempt-limit` or `launch-failed`).
 * - `launch_fallback`: selection skipped a failed candidate and fell back to an older bundle.
 * - `launch_failed`: the release bundle failed to evaluate or mount.
 * - `crash`: a crash, an abnormal exit or a JavaScript error. Carries `crash`; `sessionId` is the
 *   session that crashed, which can be an earlier process than the one that reports it.
 */
export const eventType = z.enum([
  "session_started",
  "ota_offered",
  "ota_staged",
  "ota_executed",
  "ota_ready",
  "ota_rejected",
  "ota_rolled_back",
  "launch_fallback",
  "launch_failed",
  "crash",
]);
export type EventType = z.infer<typeof eventType>;

/**
 * Reasons are enumerated so that no free text (and so no accidental personal data) leaves the
 * device. Unknown native errors map to `network` or `other`.
 */
export const eventDetail = z.enum([
  "malformed",
  "replay",
  "expired",
  "http",
  "storage",
  "tampered-manifest",
  "wrong-key",
  "wrong-fingerprint",
  "unsupported-schema",
  "invalid-bundle",
  "unavailable-rollback-target",
  "quarantined",
  "attempt-limit",
  "launch-failed",
  "network",
  "other",
]);
export type EventDetail = z.infer<typeof eventDetail>;

/** `embedded` is the bundle inside the store binary. `unknown` means the host could not tell. */
export const bundleSource = z.enum(["embedded", "ota", "unknown"]);
export type BundleSource = z.infer<typeof bundleSource>;

const timestamp = z.iso.datetime({ offset: true });

export const deviceEvent = z.object({
  eventId: uuidV7,
  sessionId: uuidV7,
  type: eventType,
  at: timestamp,
  /** The update this event is about: the candidate for offers, the launched one for executions. */
  updateId: uuidV7.optional(),
  attempt: z.int().min(1).max(100).optional(),
  detail: eventDetail.optional(),
  /** Only on `session_started`: the code this process actually runs. */
  bundle: z
    .object({
      source: bundleSource,
      updateId: uuidV7.optional(),
      sha256: sha256.optional(),
    })
    .optional(),
  /** Only on `crash`. */
  crash: crashReport.optional(),
});
export type DeviceEvent = z.infer<typeof deviceEvent>;
export type { CrashReport };

/**
 * Minimal context, no personal data: no name, account, e-mail, device name, IP, locale or
 * advertising id. The install id is random per app; the Cloud stores only a salted hash of it.
 * The device model is the hardware class (`iPhone16,2`, `Pixel 7a`), never the name a person gave it.
 */
export const ingestEnvelope = z.object({
  schema: z.union([z.literal(1), z.literal(2)]),
  sdk: z.object({ name: z.literal("nitro-observe"), version: z.string().regex(/^[0-9A-Za-z.+-]{1,40}$/) }),
  app: z.object({
    appId,
    platform,
    version: z.string().regex(/^[0-9A-Za-z.+-]{1,40}$/),
    buildNumber: z.string().regex(/^[0-9A-Za-z.+-]{1,40}$/),
    runtimeFingerprint: sha256.optional(),
    channel: channel.optional(),
  }),
  device: z.object({
    /** Major and minor OS version only, for example `26.5` or `15`. */
    osVersion: z.string().regex(/^\d{1,3}(\.\d{1,3})?$/),
    /** Schema 2: the hardware model identifier, for example `iPhone16,2` or `Pixel 7a`. */
    model: deviceModel.optional(),
  }),
  installId,
  sentAt: timestamp,
  /** Events are validated one by one; see `parseEvents`. */
  events: z.array(z.unknown()).min(1).max(ingestLimits.maxEvents),
});
export type IngestEnvelope = Omit<z.infer<typeof ingestEnvelope>, "events"> & { events: DeviceEvent[] };

export interface ParsedEvents {
  accepted: DeviceEvent[];
  /** Indexes of events dropped because of their shape or their timestamp. */
  rejected: number[];
}

/** Validates each event and drops the ones outside the accepted time window. */
export function parseEvents(events: unknown[], receivedAt: number): ParsedEvents {
  const accepted: DeviceEvent[] = [];
  const rejected: number[] = [];
  const seen = new Set<string>();
  let crashes = 0;
  events.forEach((value, index) => {
    const parsed = deviceEvent.safeParse(value);
    if (!parsed.success) {
      rejected.push(index);
      return;
    }
    const at = Date.parse(parsed.data.at);
    const tooOld = receivedAt - at > ingestLimits.maxAgeMs;
    const tooNew = at - receivedAt > ingestLimits.maxFutureMs;
    const isSession = parsed.data.type === "session_started";
    const isCrash = parsed.data.type === "crash";
    const consistent =
      isSession === (parsed.data.bundle !== undefined) && isCrash === (parsed.data.crash !== undefined);
    const overCrashLimit = isCrash && crashes >= ingestLimits.maxCrashesPerBatch;
    if (tooOld || tooNew || !consistent || overCrashLimit || seen.has(parsed.data.eventId)) {
      rejected.push(index);
      return;
    }
    if (isCrash) crashes += 1;
    seen.add(parsed.data.eventId);
    accepted.push(parsed.data);
  });
  return { accepted, rejected };
}

export interface IngestResponse {
  accepted: number;
  duplicates: number;
  rejected: number;
}
