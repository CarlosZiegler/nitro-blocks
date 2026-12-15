import type { Context } from "../core/types.ts";
import { ascRunner, type RunAsc } from "./asc.ts";
import { IosError, iosConfig, parseJson, record } from "./shared.ts";

/** Profiles and certificates that expire within this many days are reported as expiring. */
export const expiryWarningDays = 30;

const distributionCertificateTypes = ["DISTRIBUTION", "IOS_DISTRIBUTION"];
const distributionProfileTypes = ["IOS_APP_STORE", "IOS_APP_ADHOC", "IOS_APP_INHOUSE"];
const listFix =
  "Check that the App Store Connect API key is a team key with Admin or App Manager access and retry.";

export interface CertificateStatus {
  id: string;
  type: string;
  name: string;
  expirationDate?: string;
  daysLeft?: number;
}

export interface ProfileStatus {
  id: string;
  name: string;
  type: string;
  state: string;
  expirationDate?: string;
  daysLeft?: number;
  /** Why the profile cannot sign a build; absent for a usable profile. */
  stale?: string;
  /** Set when the response cannot prove which certificate the profile uses. Never deleted. */
  certificate?: "unknown";
  unknown?: string;
}

export interface SigningReport {
  bundleIdentifier: string;
  certificates: CertificateStatus[];
  profiles: ProfileStatus[];
  /** Enabled iOS devices registered for ad hoc builds. */
  devices: number;
  warnings: string[];
  /** Profile ids deleted by --repair --yes. */
  removed: string[];
}

function daysLeft(date: unknown, now: number): number | undefined {
  if (typeof date !== "string") return undefined;
  const time = Date.parse(date);
  return Number.isNaN(time) ? undefined : Math.floor((time - now) / 86_400_000);
}

function resources(stdout: string, command: string, key: "data" | "included"): Record<string, unknown>[] {
  const list = record(parseJson(stdout, command))?.[key];
  if (list === undefined && key === "included") return [];
  if (!Array.isArray(list)) throw new IosError(`${command} returned an unexpected list. ${listFix}`);
  return list.map(record).filter((entry): entry is Record<string, unknown> => entry !== undefined);
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function relatedId(resource: Record<string, unknown>, name: string): string | undefined {
  return text(record(record(record(resource.relationships)?.[name])?.data)?.id) || undefined;
}

/**
 * The ids of a to-many relationship, or undefined when the response does not prove the full set:
 * the relationship or its data is missing, an entry has no id, or paging reports more entries.
 */
export function relatedIdSet(
  resource: Record<string, unknown>,
  name: string,
): string[] | undefined {
  const relationship = record(record(resource.relationships)?.[name]);
  const data = relationship?.data;
  if (!Array.isArray(data)) return undefined;
  const ids = data.map((entry) => text(record(entry)?.id));
  if (ids.some((id) => !id)) return undefined;
  const total = record(record(relationship?.meta)?.paging)?.total;
  if (typeof total === "number" && total > ids.length) return undefined;
  return ids;
}

export interface CertificateList {
  certificates: CertificateStatus[];
  /** True only when every page was read and every certificate parsed with an id, type and expiry. */
  complete: boolean;
}

export async function listCertificates(
  ctx: Context,
  asc: RunAsc,
  now: number,
): Promise<CertificateList> {
  const result = await asc(
    [
      "certificates",
      "list",
      "--certificate-type",
      distributionCertificateTypes.join(","),
      "--paginate",
      "--output",
      "json",
    ],
    listFix,
  );
  if (ctx.dryRun) return { certificates: [], complete: false };
  const morePages = record(record(parseJson(result.stdout, "asc certificates list"))?.links)?.next;
  const certificates = resources(result.stdout, "asc certificates list", "data").map(
    (certificate) => {
      const attributes = record(certificate.attributes) ?? {};
      return {
        id: text(certificate.id),
        type: text(attributes.certificateType),
        name: text(attributes.displayName) || text(attributes.name),
        expirationDate: text(attributes.expirationDate) || undefined,
        daysLeft: daysLeft(attributes.expirationDate, now),
      };
    },
  );
  const complete =
    !morePages &&
    certificates.every(
      (certificate) =>
        certificate.id &&
        distributionCertificateTypes.includes(certificate.type) &&
        certificate.daysLeft !== undefined,
    );
  return { certificates, complete };
}

/** Lists the portal profiles of the configured bundle id. Xcode-managed profiles are not returned by the API. */
export async function listProfiles(
  ctx: Context,
  asc: RunAsc,
  { certificates, complete }: CertificateList,
  now: number,
): Promise<ProfileStatus[]> {
  const bundleIdentifier = iosConfig(ctx).bundleIdentifier;
  const result = await asc(
    ["profiles", "list", "--include", "bundleId,certificates", "--paginate", "--output", "json"],
    listFix,
  );
  if (ctx.dryRun) return [];
  const included = resources(result.stdout, "asc profiles list", "included");
  const bundleIds = new Set(
    included
      .filter(
        (entry) =>
          entry.type === "bundleIds" &&
          record(entry.attributes)?.identifier === bundleIdentifier,
      )
      .map((entry) => text(entry.id)),
  );
  const usable = new Set(
    certificates.filter((entry) => (entry.daysLeft ?? 0) >= 0).map((entry) => entry.id),
  );
  return resources(result.stdout, "asc profiles list", "data")
    .filter((profile) => bundleIds.has(relatedId(profile, "bundleId") ?? ""))
    .map((profile) => {
      const attributes = record(profile.attributes) ?? {};
      const type = text(attributes.profileType);
      const state = text(attributes.profileState);
      const left = daysLeft(attributes.expirationDate, now);
      const linked = relatedIdSet(profile, "certificates");
      const needsCertificate = distributionProfileTypes.includes(type);
      // A missing certificate is only proven by a complete relationship and a complete,
      // validated certificate list. Anything less is unknown and never deleted.
      const unknown =
        needsCertificate && (!linked || !complete)
          ? !linked
            ? "certificate relationship missing or incomplete"
            : "certificate list incomplete"
          : undefined;
      const stale =
        state === "INVALID"
          ? "invalid"
          : left !== undefined && left < 0
            ? "expired"
            : needsCertificate && !unknown && !linked?.some((id) => usable.has(id))
              ? "no current distribution certificate"
              : undefined;
      return {
        id: text(profile.id),
        name: text(attributes.name),
        type,
        state,
        expirationDate: text(attributes.expirationDate) || undefined,
        daysLeft: left,
        ...(stale ? { stale } : {}),
        ...(!stale && unknown ? { certificate: "unknown" as const, unknown } : {}),
      };
    });
}

async function countDevices(ctx: Context, asc: RunAsc): Promise<number> {
  const result = await asc(
    ["devices", "list", "--platform", "IOS", "--status", "ENABLED", "--paginate", "--output", "json"],
    listFix,
  );
  return ctx.dryRun ? 0 : resources(result.stdout, "asc devices list", "data").length;
}

function warnings(report: Omit<SigningReport, "warnings" | "removed">): string[] {
  const messages: string[] = [];
  if (report.certificates.length === 0) {
    messages.push(
      "No distribution certificate is visible to the API key. Xcode cloud signing creates one during export when the key has Admin access.",
    );
  }
  for (const certificate of report.certificates) {
    if (certificate.daysLeft !== undefined && certificate.daysLeft < expiryWarningDays) {
      messages.push(
        certificate.daysLeft < 0
          ? `Distribution certificate ${certificate.name} (${certificate.id}) has expired.`
          : `Distribution certificate ${certificate.name} (${certificate.id}) expires in ${certificate.daysLeft} days.`,
      );
    }
  }
  for (const profile of report.profiles) {
    if (profile.stale) {
      messages.push(`Profile ${profile.name} (${profile.id}) is stale: ${profile.stale}.`);
    } else if (profile.daysLeft !== undefined && profile.daysLeft < expiryWarningDays) {
      messages.push(`Profile ${profile.name} (${profile.id}) expires in ${profile.daysLeft} days.`);
    }
    if (profile.certificate === "unknown") {
      messages.push(
        `Profile ${profile.name} (${profile.id}) has an unknown certificate: ${profile.unknown}.`,
      );
    }
  }
  return messages;
}

/**
 * Reads the distribution certificates, the app's portal profiles and the registered devices.
 * With repair, stale profiles of this bundle id are listed; with repair and yes they are deleted.
 * Nothing else is created, revoked or deleted: Xcode automatic signing creates what an archive needs.
 */
export async function signingReport(
  ctx: Context,
  { repair = false, yes = false, now = Date.now() }: { repair?: boolean; yes?: boolean; now?: number } = {},
): Promise<SigningReport> {
  const asc = await ascRunner(ctx);
  const certificateList = await listCertificates(ctx, asc, now);
  const { certificates } = certificateList;
  const profiles = await listProfiles(ctx, asc, certificateList, now);
  const devices = await countDevices(ctx, asc);
  const base = { bundleIdentifier: iosConfig(ctx).bundleIdentifier, certificates, profiles, devices };
  // A dry run reads nothing from Apple, so it has nothing to warn about.
  const report: SigningReport = { ...base, warnings: ctx.dryRun ? [] : warnings(base), removed: [] };

  for (const certificate of certificates) {
    ctx.log.info(
      `Certificate ${certificate.type} ${certificate.name} (${certificate.id}) expires ${certificate.expirationDate ?? "at an unknown date"}.`,
    );
  }
  for (const profile of profiles) {
    ctx.log.info(
      `Profile ${profile.type} ${profile.name} (${profile.id}) is ${profile.state}, expires ${profile.expirationDate ?? "at an unknown date"}.`,
    );
  }
  if (!ctx.dryRun) {
    ctx.log.info(
      profiles.length
        ? `${profiles.length} portal profile(s) for ${base.bundleIdentifier}. Xcode-managed profiles are not listed by the API.`
        : `No portal profiles for ${base.bundleIdentifier}. Xcode automatic signing creates managed profiles during archive and export.`,
    );
    ctx.log.info(`${devices} enabled iOS device(s) registered for ad hoc builds.`);
  }
  for (const warning of report.warnings) ctx.log.warn(warning);

  const stale = profiles.filter((profile) => profile.stale);
  if (repair) {
    if (ctx.dryRun) {
      ctx.log.info(
        "With --yes, delete each stale profile of this bundle id with asc profiles delete --id <id> --confirm.",
      );
    } else if (stale.length === 0) {
      ctx.log.success("No stale profiles to remove.");
    } else if (!certificateList.complete) {
      // Deleting needs a complete, validated certificate list; a partial answer proves nothing.
      const message =
        "The certificate list from App Store Connect was incomplete or invalid, so no profile is deleted. Retry later.";
      if (yes) throw new IosError(message);
      ctx.log.warn(message);
    } else if (!yes) {
      for (const profile of stale) ctx.log.info(`Would delete profile ${profile.name} (${profile.id}).`);
      ctx.log.info("Pass --yes with --repair to delete them. Certificates are never revoked.");
    } else {
      for (const profile of stale) {
        await asc(
          ["profiles", "delete", "--id", profile.id, "--confirm", "--output", "json"],
          `Delete profile ${profile.id} in the Apple Developer portal or retry.`,
        );
        report.removed.push(profile.id);
        ctx.log.success(`Deleted stale profile ${profile.name} (${profile.id}).`);
      }
    }
  } else if (stale.length && !ctx.dryRun) {
    ctx.log.info("Run nitro-ship credentials --platform ios --repair to review stale profiles.");
  }
  return report;
}
