import { join, resolve } from "node:path";
import { ShipError } from "./errors.ts";
import { exists } from "./files.ts";
import { applyEdits, closingBrace, readProjectText, withoutComments } from "./native-text.ts";
import type { ProjectEdit, TextEdit } from "./native-text.ts";
import type { AndroidConfig } from "./types.ts";
import type { NativeVersion, VersionUpdate } from "./version-types.ts";

export interface GradleProject extends NativeVersion {
  applicationId: string;
  edit(update: VersionUpdate): ProjectEdit;
}

export async function readGradleProject(
  root: string,
  config: Pick<AndroidConfig, "projectDir" | "module">,
): Promise<GradleProject> {
  const moduleDir = resolve(root, config.projectDir, ...(config.module ?? "app").split(":"));
  const kotlin = join(moduleDir, "build.gradle.kts");
  const path = (await exists(kotlin)) ? kotlin : join(moduleDir, "build.gradle");
  const source = await readProjectText(path);
  const clean = withoutComments(source);
  const android = findBlock(clean, "android", path);
  const start =
    findBlock(clean.slice(android + 1, closingBrace(clean, android, path)), "defaultConfig", path) +
    android +
    1;
  const block = clean.slice(start + 1, closingBrace(clean, start, path));

  function field(name: string, literal: RegExp): { value: string; edit(value: string): TextEdit } {
    const pattern = new RegExp(
      `(?:^|[;\\r\\n])[ \\t]*${name}(?:[ \\t]*=[ \\t]*|[ \\t]+)(${literal.source})(?=[ \\t]*(?:[;\\r\\n]|$))`,
      "d",
    );
    const match = pattern.exec(block);
    const range = match?.indices?.[1];
    if (!match || !range) {
      throw new ShipError("PROJECT", `Set a literal ${name} in android.defaultConfig in ${path}.`);
    }
    const token = match[1];
    const quoted = token.startsWith('"') || token.startsWith("'");
    return {
      value: quoted ? token.slice(1, -1) : token,
      edit: (value) => ({
        start: start + 1 + range[0],
        end: start + 1 + range[1],
        value: quoted ? token[0] + value + token[0] : value,
      }),
    };
  }

  const version = field("versionName", /(?:"[^"\\$\r\n]+"|'[^'\\\r\n]+')/);
  const buildNumber = field("versionCode", /[1-9]\d*/);
  return {
    applicationId: field("applicationId", /(?:"[\w.]+"|'[\w.]+')/).value,
    version: version.value,
    buildNumber: buildNumber.value,
    edit(update) {
      const changes: TextEdit[] = [];
      if (update.version !== undefined) changes.push(version.edit(update.version));
      if (update.buildNumber !== undefined) changes.push(buildNumber.edit(update.buildNumber));
      return { path, source, updated: applyEdits(source, changes) };
    },
  };
}

function findBlock(source: string, name: string, path: string): number {
  const match = new RegExp(`(?:^|[;\\r\\n])[ \\t]*${name}\\s*\\{`).exec(source);
  if (!match) throw new ShipError("PROJECT", `Add a ${name} block to ${path}.`);
  return match.index + match[0].length - 1;
}
