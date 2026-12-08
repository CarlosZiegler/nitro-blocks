import { z } from "zod";
import { appId, channel, platform, sha256, uuidV7 } from "./ids.ts";

/** Version of the producer → Cloud report contract. Bump on a breaking change. */
export const reportSchemaVersion = 1;

const timestamp = z.iso.datetime({ offset: true });
const line = (max: number) => z.string().min(1).max(max).regex(/^[^\0\r\n]*$/, "expected a single line");

/**
 * What makes two binaries compatible for an OTA update. Several builds can share it; the
 * fingerprint is not a build id.
 */
export const runtimeDescriptor = z.object({
  runtimeFingerprint: sha256,
  frameworkId: line(200),
  hbcVersion: z.int().min(1).max(10_000),
  /** `hbc-header` is the fallback scan when the artifact carries no descriptor. */
  descriptorSource: z.enum(["descriptor", "hbc-header"]),
  hermesRevision: line(200).optional(),
  sdkVersion: line(100).optional(),
  layoutProvider: line(200).optional(),
});
export type RuntimeDescriptor = z.infer<typeof runtimeDescriptor>;

export const buildStatus = z.enum(["running", "succeeded", "failed", "canceled"]);
export type BuildStatus = z.infer<typeof buildStatus>;

export const buildPhase = z.object({
  name: z.enum(["prepare", "version", "build", "inspect", "upload-artifact", "submit"]),
  status: z.enum(["running", "succeeded", "failed", "skipped"]),
  startedAt: timestamp,
  finishedAt: timestamp.optional(),
});
export type BuildPhase = z.infer<typeof buildPhase>;

/** Logs are summarized and redacted on the producer. Secrets and local paths never leave the Mac. */
export const maxLogSummaryBytes = 16 * 1024;

export const buildReport = z.object({
  schema: z.literal(reportSchemaVersion),
  buildId: uuidV7,
  appId,
  platform,
  profile: line(64),
  distribution: z.enum(["store", "internal", "simulator"]),
  status: buildStatus,
  version: line(64).optional(),
  buildNumber: line(64).optional(),
  git: z
    .object({
      commit: z.string().regex(/^[0-9a-f]{7,64}$/).optional(),
      branch: line(200).optional(),
      dirty: z.boolean().optional(),
      /** Committer date of `commit`, for the commit-to-testers lead time. */
      committedAt: timestamp.optional(),
    })
    .optional(),
  phases: z.array(buildPhase).max(16).default([]),
  runtime: runtimeDescriptor.optional(),
  embedded: z.object({ sha256, size: z.int().min(1) }).optional(),
  artifact: z
    .object({
      kind: z.enum(["ipa", "aab", "apk", "app"]),
      fileName: line(200),
      sha256,
      size: z.int().min(1),
    })
    .optional(),
  error: z.object({ code: line(40), message: line(2000) }).optional(),
  logSummary: z.string().max(maxLogSummaryBytes).optional(),
  tool: z.object({ name: z.literal("nitro-ship"), version: line(40) }),
  startedAt: timestamp,
  finishedAt: timestamp.optional(),
});
export type BuildReport = z.infer<typeof buildReport>;

/**
 * `uploaded`, `processing`, `available_to_testers` and `unknown` say how far an external
 * confirmation reaches. A store upload is not a review.
 */
export const submissionStatus = z.enum([
  "uploading",
  "uploaded",
  "processing",
  "available_to_testers",
  "failed",
  "unknown",
]);
export type SubmissionStatus = z.infer<typeof submissionStatus>;

export const submissionReport = z.object({
  schema: z.literal(reportSchemaVersion),
  submissionId: uuidV7,
  buildId: uuidV7,
  store: z.enum(["app-store-connect", "google-play"]),
  track: line(64).optional(),
  status: submissionStatus,
  attempt: z.int().min(1).max(100).default(1),
  storeUrl: z.url({ protocol: /^https$/ }).max(2000).optional(),
  message: line(500).optional(),
  startedAt: timestamp,
  finishedAt: timestamp.optional(),
});
export type SubmissionReport = z.infer<typeof submissionReport>;

/** A signed OTA publication confirmed by the update server. */
export const updateReport = z.object({
  schema: z.literal(reportSchemaVersion),
  updateId: uuidV7,
  appId,
  platform,
  channel,
  sequence: z.int().min(1),
  rollout: z.int().min(0).max(100),
  runtimeFingerprint: sha256,
  bundle: z.object({ sha256, size: z.int().min(0) }),
  keyId: line(80).optional(),
  rollbackTo: z.union([z.literal("embedded"), uuidV7]).optional(),
  /** The store build the update was checked against, when Nitro Cloud knows it. */
  targetBuildId: uuidV7.optional(),
  publishedAt: timestamp,
});
export type UpdateReport = z.infer<typeof updateReport>;
