import type { OtaUpdate } from "nitro-blocks-ota";

export const changelogGroups = ["breaking", "features", "fixes", "performance", "other"] as const;
export type ChangelogGroup = (typeof changelogGroups)[number];

export type OtaRelease = OtaUpdate & {
  version?: string;
  message?: string;
  critical: boolean;
  changelog: Partial<Record<ChangelogGroup, readonly string[]>>;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  return (
    value
      .replace(/\p{Default_Ignorable_Code_Point}/gu, "")
      .replace(/\p{Cc}+/gu, " ")
      .trim() || undefined
  );
}

function entryText(value: unknown): string | undefined {
  const clean = text(value);
  return clean && Array.from(clean).slice(0, 300).join("").trimEnd();
}

export function readRelease(update: OtaUpdate): OtaRelease {
  let metadata: Record<string, unknown> = {};
  if (update.metadataJson && update.metadataJson.length <= 16 * 1024) {
    try {
      metadata = record(JSON.parse(update.metadataJson));
    } catch {
      // Clients running without recognized release metadata still have a valid update.
    }
  }
  const changelog: OtaRelease["changelog"] = {};
  const raw = record(metadata.changelog);
  for (const group of changelogGroups) {
    const list: unknown = raw[group];
    if (!Array.isArray(list)) continue;
    const entries = [...new Set(list.map(entryText).filter((entry) => entry !== undefined))].slice(
      0,
      100,
    );
    if (entries.length) changelog[group] = entries;
  }
  return {
    ...update,
    version: text(metadata.version),
    message: text(metadata.message),
    critical: metadata.critical === true,
    changelog,
  };
}
