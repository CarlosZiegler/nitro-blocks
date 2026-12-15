import { ShipError } from "./errors.ts";
import type { AndroidConfig, PlayTrack, Profile, SubmitOptions } from "./types.ts";

/** The release a Google Play submission writes to one track. */
export interface PlayRelease {
  track: PlayTrack;
  status: "draft" | "completed" | "inProgress";
  /** Fraction of users for an `inProgress` staged rollout, above 0 and below 1. */
  userFraction?: number;
  changesNotSentForReview: boolean;
}

export type PlayConfig = NonNullable<AndroidConfig["play"]>;

/** The track when neither `--track` nor `android.play.track` names one. */
export const defaultPlayTrack: PlayTrack = "internal";

/** Tracks that accept a staged rollout percentage. */
export const stagedRolloutTracks: readonly PlayTrack[] = ["beta", "production"];

/**
 * Resolves the track, status and staged rollout of a Play submission.
 *
 * - `--track` wins over `android.play.track`; without either the track is `internal`.
 * - `android.play.releaseStatus` and `android.play.rollout` describe the configured track only.
 *   A `--track` that names another track starts from `draft` unless `--rollout` is passed.
 * - Production needs a `store` profile and an explicit `production` track.
 * - A rollout is valid only on the beta and production tracks.
 */
export function resolvePlayRelease(
  play: PlayConfig,
  profile: Pick<Profile, "distribution">,
  options: Pick<SubmitOptions, "track" | "rollout"> = {},
): PlayRelease {
  const configured = play.track ?? defaultPlayTrack;
  const track = options.track ?? configured;
  const changesNotSentForReview = play.changesNotSentForReview ?? false;
  if (track === "production" && profile.distribution !== "store") {
    throw new ShipError(
      "PLAY_TRACK",
      `A profile with distribution ${profile.distribution} cannot submit to the production track. Use a store profile, or set the profile's android.play.track (or pass --track) to internal, alpha or beta.`,
    );
  }

  const inherits = track === configured;
  const rollout = options.rollout ?? (inherits ? play.rollout : undefined);
  if (rollout === undefined) {
    return {
      track,
      status: (inherits ? play.releaseStatus : undefined) ?? "draft",
      changesNotSentForReview,
    };
  }
  if (!Number.isInteger(rollout) || rollout < 1 || rollout > 100) {
    throw new ShipError(
      "PLAY_ROLLOUT",
      "Pass a staged rollout percentage from 1 to 100. Use releaseStatus draft to upload without releasing.",
    );
  }
  if (!stagedRolloutTracks.includes(track)) {
    throw new ShipError(
      "PLAY_ROLLOUT",
      `The ${track} track has no staged rollout. Use --track beta or production with --rollout, or set releaseStatus instead.`,
    );
  }
  if (rollout === 100) return { track, status: "completed", changesNotSentForReview };
  return { track, status: "inProgress", userFraction: rollout / 100, changesNotSentForReview };
}

/** True when testers can install the release as soon as Play commits it. */
export function playReleaseReachesTesters(release: PlayRelease): boolean {
  return release.track === "internal" && release.status === "completed";
}
