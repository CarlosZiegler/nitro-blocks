import { expect, test } from "bun:test";
import { parseConfig } from "../../src/core/config.ts";
import {
  resolvePlayRelease,
  stagedRolloutTracks,
  type PlayConfig,
  type PlayRelease,
} from "../../src/core/play-release.ts";
import type { PlayTrack, Profile } from "../../src/core/types.ts";

const serviceAccount = { env: "PLAY_JSON" };
const tracks: PlayTrack[] = ["internal", "alpha", "beta", "production"];
const distributions: Profile["distribution"][] = ["store", "internal"];

function resolve(
  play: Omit<PlayConfig, "serviceAccount">,
  options: { track?: PlayTrack; rollout?: number } = {},
  distribution: Profile["distribution"] = "store",
): PlayRelease {
  return resolvePlayRelease({ serviceAccount, ...play }, { distribution }, options);
}

test("the default track is internal and never production", () => {
  expect(resolve({})).toEqual({ track: "internal", status: "draft", changesNotSentForReview: false });
  expect(resolve({ releaseStatus: "completed" })).toMatchObject({ track: "internal", status: "completed" });
  expect(resolve({}, {}, "internal")).toMatchObject({ track: "internal", status: "draft" });
});

test("--track wins over android.play.track and does not inherit its status or rollout", () => {
  // internal testing setup: a production submission starts as a draft, not a full release.
  expect(resolve({ track: "internal", releaseStatus: "completed" }, { track: "production" })).toEqual({
    track: "production",
    status: "draft",
    changesNotSentForReview: false,
  });
  // beta at 50% does not become a 50% production rollout.
  expect(resolve({ track: "beta", rollout: 50 }, { track: "production" })).toMatchObject({
    track: "production",
    status: "draft",
  });
  // production at 10% does not block an internal submission.
  expect(resolve({ track: "production", rollout: 10 }, { track: "internal" })).toMatchObject({
    track: "internal",
    status: "draft",
  });
  // The same track keeps its configured status and rollout.
  expect(resolve({ track: "beta", rollout: 50 }, { track: "beta" })).toMatchObject({
    status: "inProgress",
    userFraction: 0.5,
  });
  expect(resolve({ track: "internal", releaseStatus: "completed" }, { track: "internal" })).toMatchObject({
    status: "completed",
  });
});

test("--rollout wins over the configured rollout and status", () => {
  expect(resolve({ track: "beta", rollout: 25 }, { rollout: 100 })).toMatchObject({ status: "completed" });
  expect(resolve({ track: "beta", releaseStatus: "draft" }, { rollout: 10 })).toMatchObject({
    status: "inProgress",
    userFraction: 0.1,
  });
  expect(resolve({ track: "internal" }, { track: "production", rollout: 10 })).toMatchObject({
    track: "production",
    status: "inProgress",
    userFraction: 0.1,
  });
  expect(() => resolve({ track: "beta" }, { rollout: 0 })).toThrow("from 1 to 100");
  expect(() => resolve({ track: "beta" }, { rollout: 12.5 })).toThrow("from 1 to 100");
});

test("a rollout is valid only on beta and production", () => {
  for (const track of ["internal", "alpha"] as const) {
    for (const rollout of [10, 100]) {
      expect(() => resolve({}, { track, rollout })).toThrow(`The ${track} track has no staged rollout`);
      expect(() => resolve({ track, rollout })).toThrow(`The ${track} track has no staged rollout`);
    }
  }
  // No --track: the rollout applies to the default internal track.
  expect(() => resolve({}, { rollout: 10 })).toThrow("The internal track has no staged rollout");
});

test("a non-store profile never reaches production", () => {
  for (const play of [{ track: "production" as const }, { track: "internal" as const }, {}]) {
    expect(() => resolve(play, { track: play.track === "production" ? undefined : "production" }, "internal")).toThrow(
      "A profile with distribution internal cannot submit to the production track",
    );
  }
  expect(() => resolve({ track: "production", releaseStatus: "completed" }, {}, "internal")).toThrow(
    "cannot submit to the production track",
  );
  expect(resolve({ track: "production" }, { track: "beta" }, "internal")).toMatchObject({ track: "beta" });
});

test("every combination of config, flags and distribution keeps the track rules", () => {
  const configs: Omit<PlayConfig, "serviceAccount">[] = [{}];
  for (const track of [undefined, ...tracks]) {
    configs.push({ track }, { track, releaseStatus: "draft" }, { track, releaseStatus: "completed" });
    if (track && stagedRolloutTracks.includes(track)) configs.push({ track, rollout: 25 }, { track, rollout: 100 });
  }
  let checked = 0;
  for (const config of configs)
    for (const track of [undefined, ...tracks])
      for (const rollout of [undefined, 10, 100])
        for (const distribution of distributions) {
          const options = { track, rollout };
          const expectedTrack = track ?? config.track ?? "internal";
          const effectiveRollout = rollout ?? (expectedTrack === (config.track ?? "internal") ? config.rollout : undefined);
          let release: PlayRelease;
          try {
            release = resolve(config, options, distribution);
          } catch (error) {
            const forbiddenProduction = expectedTrack === "production" && distribution !== "store";
            const forbiddenRollout = effectiveRollout !== undefined && !stagedRolloutTracks.includes(expectedTrack);
            expect(forbiddenProduction || forbiddenRollout).toBe(true);
            expect((error as { code?: string }).code).toBe(forbiddenProduction ? "PLAY_TRACK" : "PLAY_ROLLOUT");
            checked++;
            continue;
          }
          expect(release.track).toBe(expectedTrack);
          if (release.track === "production") {
            expect(distribution).toBe("store");
            expect(track === "production" || config.track === "production").toBe(true);
          }
          if (release.status === "inProgress" || effectiveRollout !== undefined) {
            expect(stagedRolloutTracks).toContain(release.track);
          }
          // A track other than the configured one starts from draft unless --rollout says otherwise.
          if (track !== undefined && track !== (config.track ?? "internal") && rollout === undefined) {
            expect(release.status).toBe("draft");
          }
          checked++;
        }
  expect(checked).toBe(configs.length * 5 * 3 * 2);
});

function withPlay(play: Record<string, unknown>, profilePlay?: Record<string, unknown>) {
  return {
    app: { name: "NitroUI", version: "1.0" },
    android: { projectDir: "android", applicationId: "com.example.nitroui", play: { serviceAccount, ...play } },
    profiles: {
      production: { distribution: "store" },
      ...(profilePlay && {
        preview: {
          distribution: "internal",
          android: { play: { serviceAccount, ...profilePlay } },
        },
      }),
    },
  };
}

test("nitro-ship.json rejects a contradictory or out-of-range Play rollout", () => {
  expect(() => parseConfig(withPlay({}))).not.toThrow();
  expect(() => parseConfig(withPlay({ track: "beta", rollout: 1 }))).not.toThrow();
  expect(() => parseConfig(withPlay({ track: "production", rollout: 100 }))).not.toThrow();
  for (const rollout of [0, 101, 12.5, "10", null]) {
    expect(() => parseConfig(withPlay({ track: "beta", rollout }))).toThrow(
      "$.android.play.rollout: expected an integer percentage from 1 to 100.",
    );
  }
  for (const releaseStatus of ["draft", "completed"]) {
    expect(() => parseConfig(withPlay({ track: "production", releaseStatus, rollout: 10 }))).toThrow(
      "$.android.play.rollout: remove releaseStatus",
    );
  }
  for (const track of [undefined, "internal", "alpha"]) {
    expect(() => parseConfig(withPlay({ ...(track && { track }), rollout: 50 }))).toThrow(
      "$.android.play.rollout: a staged rollout needs track beta or production.",
    );
  }
  expect(() => parseConfig(withPlay({}, { track: "internal", rollout: 50 }))).toThrow(
    '$.profiles["preview"].android.play.rollout: a staged rollout needs track beta or production.',
  );
  expect(() => parseConfig(withPlay({ changesNotSentForReview: "yes" }))).toThrow(
    "$.android.play.changesNotSentForReview: expected a boolean.",
  );
  expect(() => parseConfig(withPlay({ track: "qa" }))).toThrow("$.android.play.track: expected one of");
});
