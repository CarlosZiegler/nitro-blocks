import { readFile, readdir } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import { ShipError, hasErrorCode } from "./errors.ts";
import { applyEdits, closingBrace, escapePattern, readProjectText } from "./native-text.ts";
import type { ProjectEdit, TextEdit } from "./native-text.ts";
import type { IosConfig } from "./types.ts";
import { marketingVersionPattern } from "./version-types.ts";
import type { NativeVersion, VersionUpdate } from "./version-types.ts";

export interface XcodeProject extends NativeVersion {
  name: string;
  scheme: string;
  configuration: string;
  bundleIdentifier: string;
  teamId?: string;
  edit(update: VersionUpdate): ProjectEdit;
}

interface PbxObject {
  start: number;
  body: string;
}

type XcodeSelection = Pick<IosConfig, "project" | "scheme" | "configuration" | "bundleIdentifier">;

export async function readXcodeProject(
  root: string,
  config: Pick<XcodeSelection, "project"> & Partial<XcodeSelection>,
): Promise<XcodeProject> {
  const container = resolve(root, config.project);
  const project = await resolveProject(container);
  const path = join(project, "project.pbxproj");
  const source = await readProjectText(path);
  const objects = readObjects(source, path);
  const targets = Object.entries(objects).filter(
    ([, object]) =>
      property(object.body, "isa") === "PBXNativeTarget" &&
      property(object.body, "productType") === "com.apple.product-type.application",
  );
  const schemes = await sharedSchemes(container === project ? [project] : [container, project]);
  const selectedScheme = config.scheme ?? inferScheme(schemes, targets, project);
  const scheme = schemes.get(selectedScheme);
  const archiveConfiguration = scheme?.match(
    /<ArchiveAction\b[^>]*\bbuildConfiguration="([^"]+)"/,
  )?.[1];
  const configuration = config.configuration ?? archiveConfiguration ?? "Release";
  const schemeTargets = [
    ...(scheme?.matchAll(/<BuildableReference\b[^>]*\bBlueprintIdentifier="([^"]+)"/g) ?? []),
  ];
  const scopedTargets = targets.filter(([id]) => schemeTargets.some((match) => match[1] === id));
  const candidates = scopedTargets.length ? scopedTargets : targets;
  const candidatesWithSettings = candidates.map(([, target]) => {
    const variants = buildVariants(objects, target);
    const release = variants.find((variant) => property(variant.body, "name") === configuration);
    return { target, variants, release };
  });

  const rootObject = objects[source.match(/\brootObject\s*=\s*(\w+)/)?.[1] ?? ""];
  const common =
    rootObject &&
    buildVariants(objects, rootObject).find(
      (variant) => property(variant.body, "name") === configuration,
    );
  function effective(release: PbxObject | undefined, key: string): string | undefined {
    const inherited = common && property(common.body, key);
    const local = release && property(release.body, key);
    return local === undefined || /^\$[({]inherited[)}]$/.test(local) ? inherited : local;
  }

  const selected =
    (config.bundleIdentifier &&
      candidatesWithSettings.find(
        ({ release }) =>
          fromEnvironment(effective(release, "PRODUCT_BUNDLE_IDENTIFIER")) === config.bundleIdentifier,
      )) ||
    candidatesWithSettings.find(({ target }) => property(target.body, "name") === selectedScheme) ||
    (candidatesWithSettings.length === 1 ? candidatesWithSettings[0] : undefined);
  if (!selected?.release) {
    throw new ShipError(
      "PROJECT",
      `Cannot identify the ${configuration} app target for scheme ${selectedScheme} in ${path}. Check the shared scheme and build configuration.`,
    );
  }

  function literal(key: string, format: RegExp, required: true): string;
  function literal(key: string, format: RegExp, required: false): string | undefined;
  function literal(key: string, format: RegExp, required: boolean): string | undefined {
    const raw = effective(selected && selected.release, key);
    const value = key === "PRODUCT_BUNDLE_IDENTIFIER" ? fromEnvironment(raw) : raw;
    if (!value && !required) return undefined;
    if (value && format.test(value)) return value;
    throw new ShipError("PROJECT", `Set a literal ${key} for ${configuration} in ${path}.`);
  }

  return {
    name: property(selected.target.body, "name") ?? selectedScheme,
    scheme: selectedScheme,
    configuration,
    version: literal("MARKETING_VERSION", marketingVersionPattern, true),
    buildNumber: literal("CURRENT_PROJECT_VERSION", /^\d+(?:\.\d+){0,2}$/, true),
    bundleIdentifier: literal("PRODUCT_BUNDLE_IDENTIFIER", /^[\w.-]+$/, true),
    teamId: effective(selected.release, "DEVELOPMENT_TEAM")?.match(/^[A-Z0-9]+$/)?.[0],
    edit(update) {
      const edits = selected.variants.flatMap((object) => versionEdits(object, update, path));
      return { path, source, updated: applyEdits(source, edits) };
    },
  };
}

/**
 * Resolves `$(NAME)` and `$(NAME:default=value)` from the environment, as xcodebuild does for
 * settings that no build configuration defines. Other references stay as written.
 */
export function fromEnvironment(
  value: string | undefined,
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  return value?.replace(
    /\$[({]([A-Za-z_]\w*)(?::default=([^)}]*))?[)}]/g,
    (reference, name: string, fallback: string | undefined) => env[name] || fallback || reference,
  );
}

function property(body: string, key: string): string | undefined {
  const match = new RegExp(
    `^\\s*${escapePattern(key)}\\s*=\\s*(?:"((?:\\\\.|[^"\\\\])*)"|([^;\\r\\n]*?))(?:[ \\t]*\\/\\*[^\\r\\n]*?\\*\\/)?[ \\t]*;`,
    "m",
  ).exec(body);
  return match?.[1] ?? match?.[2];
}

function readObjects(source: string, path: string): Record<string, PbxObject> {
  const objects: Record<string, PbxObject> = {};
  const declaration = /^[ \t]*([A-Fa-f\d]{24})(?:[ \t]*\/\*[^\r\n]*?\*\/)?[ \t]*=[ \t]*\{/gm;
  let match: RegExpExecArray | null;
  while ((match = declaration.exec(source))) {
    const start = match.index + match[0].length;
    const end = closingBrace(source, start - 1, path);
    objects[match[1]] = { start, body: source.slice(start, end) };
    declaration.lastIndex = end + 1;
  }
  return objects;
}

function buildVariants(objects: Record<string, PbxObject>, owner: PbxObject): PbxObject[] {
  const list = objects[property(owner.body, "buildConfigurationList") ?? ""];
  const variants = list?.body.match(/\bbuildConfigurations\s*=\s*\(([\s\S]*?)\);/)?.[1] ?? "";
  return [...variants.matchAll(/^\s*([A-Fa-f\d]{24})\b/gm)].flatMap((match) =>
    objects[match[1]] ? [objects[match[1]]] : [],
  );
}

function versionEdits(object: PbxObject, update: VersionUpdate, path: string): TextEdit[] {
  const settings = /^[ \t]*buildSettings[ \t]*=[ \t]*\{/m.exec(object.body);
  if (!settings)
    throw new ShipError("PROJECT", `Add a buildSettings block to the app target in ${path}.`);
  const start = settings.index + settings[0].length;
  const block = object.body.slice(start, closingBrace(object.body, start - 1, path));
  const changes = {
    MARKETING_VERSION: update.version,
    CURRENT_PROJECT_VERSION: update.buildNumber,
  };
  const existing: TextEdit[] = [];
  let insert = "";
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    const setting = new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*([^;\\r\\n]+);`, "md").exec(block);
    const range = setting?.indices?.[1];
    if (range) {
      const startOffset = object.start + start + range[0];
      existing.push({ start: startOffset, end: object.start + start + range[1], value });
    } else {
      const newline = object.body.includes("\r\n") ? "\r\n" : "\n";
      const indent = settings[0].match(/^[ \t]*/)?.[0] ?? "";
      insert += `${newline}${indent}\t${key} = ${value};`;
    }
  }
  if (insert)
    existing.push({ start: object.start + start, end: object.start + start, value: insert });
  return existing;
}

async function resolveProject(path: string): Promise<string> {
  if (extname(path) === ".xcodeproj") return path;
  const workspace = await readProjectText(join(path, "contents.xcworkspacedata"));
  const projects = [
    ...workspace.matchAll(/\blocation="(?:group|container):([^"]+\.xcodeproj)"/g),
  ].map((match) => resolve(dirname(path), match[1].replaceAll("&amp;", "&")));
  if (projects.length === 1) return projects[0];
  throw new ShipError(
    "PROJECT",
    `Cannot identify one Xcode project inside ${path}. Use the app's .xcodeproj for version and init detection.`,
  );
}

async function sharedSchemes(containers: string[]): Promise<Map<string, string>> {
  const schemes = new Map<string, string>();
  for (const container of containers) {
    const directory = join(container, "xcshareddata", "xcschemes");
    const files = await readdir(directory).catch((error: unknown) => {
      if (hasErrorCode(error, "ENOENT")) return [];
      throw error;
    });
    for (const file of files) {
      const name = basename(file, ".xcscheme");
      if (file.endsWith(".xcscheme") && !schemes.has(name)) {
        schemes.set(name, await readFile(join(directory, file), "utf8"));
      }
    }
  }
  return schemes;
}

function inferScheme(
  schemes: Map<string, string>,
  targets: [string, PbxObject][],
  project: string,
): string {
  const matching = [...schemes].filter(([, scheme]) =>
    targets.some(([id]) => scheme.includes(`BlueprintIdentifier="${id}"`)),
  );
  const named = matching.find(([name]) => name === basename(project, ".xcodeproj"));
  if (named) return named[0];
  if (matching.length === 1) return matching[0][0];
  const targetName = targets.length === 1 ? property(targets[0][1].body, "name") : undefined;
  if (!matching.length && targetName) return targetName;
  throw new ShipError(
    "PROJECT",
    `Cannot choose a scheme for ${project}. Share exactly one app archive scheme or configure ios.scheme.`,
  );
}
