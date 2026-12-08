import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import type { Manifest } from "nitro-ota-publish";
import type { CliArgs } from "../core/args.ts";
import { childEnv } from "../core/child-env.ts";
import { ShipError } from "../core/errors.ts";

const exec = promisify(execFile);
const commitId = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const metadataLimit = 8 * 1024;
const groups = ["breaking", "features", "fixes", "performance"] as const;
type Group = (typeof groups)[number];
type Changelog = Partial<Record<Group, string[]>>;
const ignored = /\p{Default_Ignorable_Code_Point}/gu;

export function groupCommits(commits: readonly { subject: string; body: string }[]): Changelog {
  const changelog: Changelog = {};
  for (const { subject, body } of commits) {
    const cleanSubject = cleanLine(subject);
    const conventional = /^(\w+)(?:\([^)]+\))?(!)?:\s+(.+)$/u.exec(cleanSubject);
    const [, type, breaking, title] = conventional ?? [];
    const group =
      breaking ||
      type === "breaking" ||
      /^BREAKING[ -]CHANGE:\s+\S/m.test(body.replace(ignored, ""))
        ? "breaking"
        : type === "feat"
          ? "features"
          : type === "fix"
            ? "fixes"
            : type === "perf"
              ? "performance"
              : undefined;
    if (!group) continue;
    const line = capEntry(redactTokens(title ?? cleanSubject));
    if (!line) continue;
    const entries = (changelog[group] ??= []);
    if (!entries.includes(line)) entries.push(line);
  }
  return changelog;
}

function cleanLine(value: string): string {
  return value
    .replace(ignored, "")
    .replace(/\p{Cc}+/gu, " ")
    .trim();
}

function capEntry(value: string): string {
  return Array.from(value).slice(0, 300).join("").trimEnd();
}

function redactTokens(value: string): string {
  return value
    .replace(/(\bhttps?:\/\/)[^\s/@]+@/gi, "$1[REDACTED]@")
    .replace(/(\bBearer\s+)[a-z\d._~+\/=-]+/gi, "$1[REDACTED]")
    .replace(
      /(\b[\w-]*(?:token|secret|password|api[_-]?key)\b\s*[:=]\s*)(?:"[^"]+"|'[^']+'|[^\s,;]+)/gi,
      "$1[REDACTED]",
    )
    .replace(
      /\b(?:github_pat_\w+|gh[pousr]_\w+|xox[a-z]-[\w-]+|(?:AKIA|ASIA)[A-Z0-9]{16}|npm_\w+|[rs]k_(?:live|test)_\w+|sk-[\w-]{12,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)\b/g,
      "[REDACTED]",
    )
    .replace(/\b[A-Za-z\d_+/-]{32,}={0,2}/g, (word) =>
      /[A-Za-z]/.test(word) && /\d/.test(word) ? "[REDACTED]" : word,
    );
}

function fits(metadata: Record<string, unknown>): boolean {
  return Buffer.byteLength(JSON.stringify(metadata)) <= metadataLimit;
}

export async function prepareReleaseNotes(
  root: string,
  args: Pick<CliArgs, "message" | "changelog" | "changelogFromGit" | "critical" | "rollback">,
  fields: Record<string, unknown>,
) {
  const base = { ...fields };
  if (typeof base.version === "string") base.version = cleanLine(base.version);
  if (args.message) base.message = cleanLine(args.message);
  if (args.critical) base.critical = true;
  const head =
    args.changelogFromGit && !args.changelog && !args.rollback
      ? await git(root, ["rev-parse", "--verify", "HEAD"])
      : undefined;
  const commit = head && commitId.test(head) ? head : undefined;
  if (commit) base.sourceCommit = commit;
  if (!fits(base)) throw new ShipError("OTA", "Release metadata exceeds 8 KiB. Shorten --message.");

  let preview = base;
  if (args.changelog) {
    const lines = await readNotes(resolve(root, args.changelog));
    preview = { ...base, changelog: { other: lines } };
    if (!fits(preview))
      throw new ShipError("OTA", "Release metadata exceeds 8 KiB. Shorten the changelog.");
  }

  return {
    preview,
    async forPrevious(
      previous?: Pick<Manifest, "createdAt" | "metadata">,
    ): Promise<Record<string, unknown>> {
      if (!commit) return preview;
      let range = commit;
      const sourceCommit = previous?.metadata.sourceCommit;
      const byCommit =
        typeof sourceCommit === "string" &&
        commitId.test(sourceCommit) &&
        (await git(root, ["merge-base", "--is-ancestor", sourceCommit, commit])) !== undefined;
      let cutoff: number | undefined;
      if (byCommit) {
        range = `${sourceCommit}..${commit}`;
      } else if (previous) {
        cutoff = Date.parse(previous.createdAt);
        if (!Number.isFinite(cutoff)) return preview;
      }
      const history = await git(root, [
        "log",
        "-z",
        "--no-show-signature",
        "--full-history",
        "--no-merges",
        previous ? "-100" : "-20",
        "--format=%ct%x00%s%x00%b",
        ...(cutoff === undefined ? [] : [`--since-as-filter=${new Date(cutoff).toISOString()}`]),
        range,
        "--",
        ".",
      ]);
      if (!history) return preview;
      const fields = history.split("\0");
      const commits: { subject: string; body: string }[] = [];
      for (let index = 0; index + 2 < fields.length; index += 3) {
        if (cutoff !== undefined && Number(fields[index]) * 1000 <= cutoff) continue;
        commits.push({ subject: fields[index + 1]!, body: fields[index + 2]! });
      }
      return fitGenerated(base, groupCommits(commits));
    },
  };
}

function fitGenerated(base: Record<string, unknown>, grouped: Changelog): Record<string, unknown> {
  const changelog: Changelog = {};
  const metadata = { ...base, changelog };
  for (const group of groups) {
    for (const line of grouped[group] ?? []) {
      const current = (changelog[group] ??= []);
      current.push(line);
      if (!fits(metadata)) current.pop();
    }
    if (changelog[group]?.length === 0) delete changelog[group];
  }
  return Object.keys(changelog).length ? metadata : base;
}

async function git(root: string, args: string[]): Promise<string | undefined> {
  try {
    const { stdout } = await exec("git", args, { cwd: root, env: childEnv(), maxBuffer: 1024 * 1024 });
    return stdout.trim();
  } catch {
    return undefined;
  }
}

async function readNotes(path: string): Promise<string[]> {
  try {
    const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > metadataLimit)
        throw new Error("Expected a text file of 8 KiB or less.");
      const buffer = Buffer.alloc(metadataLimit + 1);
      const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
      if (bytesRead > metadataLimit) throw new Error("Expected a text file of 8 KiB or less.");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, bytesRead));
      const lines = text
        .split(/\r?\n/)
        .map((line) => capEntry(cleanLine(line).replace(/^(?:[-*+] |\d+[.)] )/, "")))
        .filter(Boolean);
      if (!lines.length) throw new Error("The changelog is empty.");
      return lines;
    } finally {
      await file.close();
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ShipError("OTA", `Cannot read --changelog ${path}. ${detail}`, { cause: error });
  }
}
