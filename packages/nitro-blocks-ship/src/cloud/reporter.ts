import { resolveCloudToken } from "./credentials.ts";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { promisify } from "node:util";
import { childEnv } from "../core/child-env.ts";
import {
  buildReport,
  maxLogSummaryBytes,
  maxSourceMapBytes,
  maxSourceMapLines,
  maxSourceMapSegments,
  scrubText,
  sourceMapFits,
  sourceMapUpload,
  type SourceMapUpload,
  type SourceMapV3,
  submissionReport,
  summarizeLog,
  updateReport,
  type BuildPhase,
  type BuildReport,
  type SubmissionReport,
  type UpdateReport,
} from "nitro-blocks-cloud-contract";
import { hasErrorCode } from "../core/errors.ts";
import { writeAtomic } from "../core/files.ts";
import type { Context } from "../core/types.ts";

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export const toolVersion = "0.1.0";
const timeoutMs = 8000;
const sourceMapTimeoutMs = 120_000;
const maxUploadBytes = 95 * 1024 * 1024;

interface Pending {
  method: "PUT" | "POST";
  path: string;
  body: unknown;
}

/**
 * Reports builds, submissions and OTA publications to Nitro Cloud when `cloud` is configured.
 *
 * Every method resolves; none throws. A Cloud outage, a bad token or an invalid report is logged
 * as a warning and never turns a local build, submit or update into a failure. Reports that
 * could not be delivered wait in `.nitro-ship/cloud-outbox` and are sent on the next run, with
 * the same client-born ids so the Cloud updates the record instead of creating a second one.
 */
export interface CloudReporter {
  readonly enabled: boolean;
  build(report: BuildReport): Promise<void>;
  submission(report: SubmissionReport): Promise<void>;
  update(projectUpdate: UpdateReport): Promise<void>;
  uploadArtifact(buildId: string, path: string): Promise<void>;
  /** Uploads the map of one bytecode bundle for crash symbolication. Queued like reports when the Cloud is down. */
  uploadSourceMap(upload: Omit<SourceMapUpload, "schema" | "kind" | "map">, map: SourceMapV3): Promise<void>;
}

const disabled: CloudReporter = {
  enabled: false,
  async build() {},
  async submission() {},
  async update() {},
  async uploadArtifact() {},
  async uploadSourceMap() {},
};

export async function createCloudReporter(
  ctx: Context,
  options: { env: NodeJS.ProcessEnv; fetchImpl?: FetchLike },
): Promise<CloudReporter> {
  const cloud = ctx.config.cloud;
  if (!cloud?.projectId || options.env.NITRO_CLOUD_DISABLED === "1") return disabled;
  if (ctx.dryRun) {
    ctx.log.info(`Dry run: would report to Nitro Cloud at ${cloud.url}.`);
    return disabled;
  }
  let bearer: string | undefined;
  try {
    bearer = await resolveCloudToken(cloud, ctx.secrets, options.env);
  } catch {
    ctx.log.warn("Nitro Cloud reporting is off: the cloud.token secret could not be read.");
    return disabled;
  }
  if (!bearer) {
    ctx.log.warn("Nitro Cloud reporting is off: set NITRO_CLOUD_TOKEN or cloud.token to a Nitro Cloud API token.");
    return disabled;
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const outbox = join(ctx.root, ".nitro-ship", "cloud-outbox");
  const origin = cloud.url.replace(/\/+$/, "");
  let sequence = 0;

  async function send(item: Pending): Promise<"sent" | "rejected" | "retry"> {
    try {
      const response = await fetchImpl(`${origin}${item.path}`, {
        method: item.method,
        headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
        body: JSON.stringify(item.body),
        signal: AbortSignal.timeout(item.path.includes("/sourcemaps/") ? sourceMapTimeoutMs : timeoutMs),
      });
      if (response.ok) return "sent";
      if (response.status === 408 || response.status === 429 || response.status >= 500) return "retry";
      const detail = await response.json().then((body) => (body as { error?: string }).error).catch(() => undefined);
      ctx.log.warn(`Nitro Cloud refused a report (${response.status})${detail ? `: ${scrubText(detail)}` : ""}.`);
      return "rejected";
    } catch {
      return "retry";
    }
  }

  async function queue(item: Pending): Promise<void> {
    try {
      await mkdir(outbox, { recursive: true, mode: 0o700 });
      sequence += 1;
      const name = `${Date.now()}-${process.pid}-${sequence}.json`;
      await writeAtomic(join(outbox, name), `${JSON.stringify(item)}\n`, 0o600);
      ctx.log.warn("Nitro Cloud is unavailable. The report is queued and will be sent on the next run.");
    } catch {
      ctx.log.warn("Nitro Cloud is unavailable and the report could not be queued.");
    }
  }

  async function deliver(item: Pending): Promise<void> {
    if ((await send(item)) === "retry") await queue(item);
  }

  async function flushOutbox(): Promise<void> {
    let names: string[];
    try {
      names = (await readdir(outbox)).filter((name) => name.endsWith(".json")).sort();
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) return;
      throw error;
    }
    for (const name of names) {
      const path = join(outbox, name);
      try {
        const contents = await readFile(path, "utf8");
        let item: Pending;
        try {
          item = JSON.parse(contents) as Pending;
        } catch {
          await rm(path, { force: true });
          continue;
        }
        const outcome = await send(item);
        if (outcome === "retry") return;
        await rm(path, { force: true });
      } catch (error) {
        if (!hasErrorCode(error, "ENOENT")) ctx.log.warn("Could not process an entry in the Nitro Cloud outbox.");
      }
    }
  }

  await flushOutbox().catch(() => {
    ctx.log.warn("Could not process the Nitro Cloud outbox. New reports will still be sent.");
  });
  const projectId = cloud.projectId;

  return {
    enabled: true,
    async build(report) {
      const parsed = buildReport.safeParse(report);
      if (!parsed.success) {
        ctx.log.warn("Skipped a Nitro Cloud build report that does not match the contract.");
        return;
      }
      await deliver({ method: "PUT", path: `/v1/projects/${projectId}/builds/${report.buildId}`, body: parsed.data });
    },
    async submission(report) {
      const parsed = submissionReport.safeParse(report);
      if (!parsed.success) {
        ctx.log.warn("Skipped a Nitro Cloud submission report that does not match the contract.");
        return;
      }
      await deliver({
        method: "PUT",
        path: `/v1/builds/${report.buildId}/submissions/${report.submissionId}`,
        body: parsed.data,
      });
    },
    async update(report) {
      const parsed = updateReport.safeParse(report);
      if (!parsed.success) {
        ctx.log.warn("Skipped a Nitro Cloud update report that does not match the contract.");
        return;
      }
      await deliver({ method: "PUT", path: `/v1/projects/${projectId}/updates/${report.updateId}`, body: parsed.data });
    },
    async uploadSourceMap(upload, map) {
      const parsed = sourceMapUpload.safeParse({ schema: 1, kind: "hermes-bytecode", ...upload, map });
      if (!parsed.success) {
        ctx.log.warn("Skipped a source map that does not match the Nitro Cloud contract.");
        return;
      }
      if (!sourceMapFits(parsed.data)) {
        ctx.log.warn(
          `Skipped the source map: Nitro Cloud accepts up to ${maxSourceMapBytes / 1024 / 1024} MiB, ${maxSourceMapLines} generated lines and ${maxSourceMapSegments} mappings per map.`,
        );
        return;
      }
      await deliver({
        method: "PUT",
        path: `/v1/projects/${projectId}/sourcemaps/${upload.bundleSha256}`,
        body: parsed.data,
      });
    },
    async uploadArtifact(buildId, path) {
      if (!cloud.uploadArtifacts) return;
      try {
        const details = await stat(path);
        if (!details.isFile() || details.size > maxUploadBytes) {
          ctx.log.warn("Skipped the artifact upload: Nitro Cloud accepts files up to 95 MB in this version.");
          return;
        }
        const digest = await sha256File(path);
        const kind = artifactKind(path);
        if (!kind) return;
        const reserved = await fetchImpl(`${origin}/v1/builds/${buildId}/artifacts`, {
          method: "POST",
          headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
          body: JSON.stringify({ kind, fileName: basename(path).replace(/[^A-Za-z0-9._ -]/g, "_"), size: details.size, sha256: digest }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!reserved.ok) throw new Error(String(reserved.status));
        const { uploadUrl } = (await reserved.json()) as { uploadUrl: string };
        const uploaded = await fetchImpl(`${origin}${uploadUrl}`, {
          method: "PUT",
          headers: { authorization: `Bearer ${bearer}`, "content-length": String(details.size) },
          body: await readFile(path),
          signal: AbortSignal.timeout(10 * 60 * 1000),
        });
        if (!uploaded.ok) throw new Error(String(uploaded.status));
        ctx.log.info("Uploaded the artifact to Nitro Cloud.");
      } catch {
        ctx.log.warn("The artifact upload to Nitro Cloud failed. The build itself is unaffected.");
      }
    },
  };
}

export function artifactKind(path: string): "ipa" | "aab" | "apk" | "app" | undefined {
  const extension = extname(path).slice(1).toLowerCase();
  return extension === "ipa" || extension === "aab" || extension === "apk" || extension === "app" ? extension : undefined;
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

const run = promisify(execFile);

/** Commit, branch and dirty flag of the app checkout; absent outside Git. */
export async function gitInfo(root: string): Promise<BuildReport["git"]> {
  const git = async (...args: string[]) =>
    (await run("git", args, { cwd: root, env: childEnv(), timeout: 3000, maxBuffer: 1024 * 1024 })).stdout.trim();
  try {
    const [commit, branch, status, committed] = await Promise.all([
      git("rev-parse", "HEAD"),
      git("rev-parse", "--abbrev-ref", "HEAD"),
      git("status", "--porcelain", "--untracked-files=no"),
      git("show", "-s", "--format=%cI", "HEAD"),
    ]);
    const committedAt = Date.parse(committed);
    return {
      commit: /^[0-9a-f]{7,64}$/.test(commit) ? commit : undefined,
      branch: branch && branch !== "HEAD" && !/[\r\n]/.test(branch) ? branch.slice(0, 200) : undefined,
      dirty: status.length > 0,
      committedAt: Number.isNaN(committedAt) ? undefined : new Date(committedAt).toISOString(),
    };
  } catch {
    return undefined;
  }
}

/** One-line, scrubbed error text and a scrubbed log tail for a failed step. */
export function failureDetails(error: unknown, redact: (text: string) => string): Pick<BuildReport, "error" | "logSummary"> {
  const raw = redact(error instanceof Error ? error.message : String(error));
  const code = error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : "UNEXPECTED";
  const firstLine = scrubText(raw.split("\n").find((line) => line.trim()) ?? "The build failed.").slice(0, 2000);
  return {
    error: { code: code.slice(0, 40), message: firstLine },
    logSummary: summarizeLog(raw, maxLogSummaryBytes),
  };
}

export function phase(name: BuildPhase["name"], status: BuildPhase["status"], startedAt: string, finishedAt?: string): BuildPhase {
  return { name, status, startedAt, ...(finishedAt && { finishedAt }) };
}
