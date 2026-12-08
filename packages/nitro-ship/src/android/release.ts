import { extname, resolve } from "node:path";
import type {
  BuildResult,
  Context,
  SubmitOptions,
  SubmitResult,
} from "../core/types.ts";
import { resolvePlayRelease, type PlayRelease } from "../core/play-release.ts";
import { PlayApi } from "./play-api.ts";
import { gradleVersionCode, maxVersionCode } from "./project.ts";
import { androidConfig, AndroidShipError, isFile } from "./shared.ts";

export async function nextAndroidBuildNumber(ctx: Context): Promise<string> {
  const config = androidConfig(ctx);
  if ((ctx.profile.autoIncrement ?? ctx.profile.distribution === "store") && config.play) {
    let maximum = 0;
    try {
      const play = await PlayApi.connect(ctx, config.applicationId, config.play);
      maximum = await play.withEdit((edit) => play.maximumVersionCode(edit));
    } catch (error) {
      const message = error instanceof AndroidShipError ? error.message : "The Play lookup failed.";
      ctx.log.warn(`${message} Falling back to Gradle's versionCode.`);
    }
    if (maximum === maxVersionCode) {
      throw new AndroidShipError(
        "PLAY_VERSION_LIMIT",
        "This app has reached Google Play's maximum versionCode (2100000000).",
      );
    }
    if (maximum > 0) return String(maximum + 1);
    if (ctx.dryRun)
      ctx.log.info(
        "Use the Gradle versionCode for this plan. A live build uses Play's maximum versionCode plus one when available.",
      );
  }
  return gradleVersionCode(ctx);
}

function describe(release: PlayRelease): string {
  if (release.status === "inProgress") {
    return `${release.track} (staged rollout to ${Math.round((release.userFraction ?? 0) * 100)}%)`;
  }
  return `${release.track} (${release.status})`;
}

export async function submitAndroid(
  ctx: Context,
  artifact: BuildResult,
  options: SubmitOptions = {},
): Promise<SubmitResult> {
  const config = androidConfig(ctx);
  if (!config.play) {
    throw new AndroidShipError(
      "PLAY_CONFIG",
      "Run nitro-ship credentials --platform android or configure android.play.",
    );
  }
  if (
    ctx.profile.distribution === "simulator" ||
    artifact.platform !== "android" ||
    extname(artifact.artifactPath) !== ".aab"
  ) {
    throw new AndroidShipError(
      "PLAY_ARTIFACT",
      "Use an internal or store profile and pass an Android App Bundle (.aab).",
    );
  }
  const path = resolve(ctx.root, artifact.artifactPath);
  if (!ctx.dryRun && !(await isFile(path))) {
    throw new AndroidShipError(
      "PLAY_ARTIFACT",
      "Provide a readable Android App Bundle with --path or build it again.",
    );
  }
  const release = resolvePlayRelease(config.play, ctx.profile, options);
  const play = await PlayApi.connect(ctx, config.applicationId, config.play);
  const code = await play.withEdit(
    async (edit) => {
      const code = await play.upload(edit, path);
      await play.updateTrack(edit, release, code);
      return code;
    },
    true,
    { changesNotSentForReview: release.changesNotSentForReview },
  );
  return {
    platform: "android",
    message: ctx.dryRun
      ? `Planned Google Play submission to ${describe(release)}.`
      : `Committed Google Play versionCode ${code} to ${describe(release)}.`,
    url: "https://play.google.com/console/",
  };
}
