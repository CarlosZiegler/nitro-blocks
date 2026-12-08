import { stat } from "node:fs/promises";
import type { Context, DoctorCheck } from "../core/types.ts";
import { appId, ascRunner } from "./asc.ts";
import { IosError, record, runIos, withIosFileError } from "./shared.ts";
import { containerArgs, parseXcodeJson, projectFix, resolveTeamId, signingFix } from "./xcode.ts";

async function check(
  name: string,
  fix: string,
  action: () => Promise<string>,
): Promise<DoctorCheck> {
  try {
    return { name, ok: true, message: await action() };
  } catch (error) {
    return {
      name,
      ok: false,
      message: error instanceof IosError ? error.message : "The check could not finish.",
      fix,
    };
  }
}

export async function doctorIos(ctx: Context): Promise<DoctorCheck[]> {
  const ios = ctx.ios;
  if (!ios)
    return [
      {
        name: "iOS configuration",
        ok: false,
        message: "No iOS configuration found.",
        fix: "Run nitro-ship init or add ios to nitro-ship.json.",
      },
    ];

  const selectFix =
    "Select the full Xcode installation with sudo xcode-select --switch /Applications/Xcode.app/Contents/Developer.";
  const ascFix = "Install asc and put it on PATH, for example with brew install asc.";
  const nitroFix = "Install the example app's workspace dependencies with pnpm install.";
  const checks = [
    await check("Selected Xcode", selectFix, async () => {
      const { stdout } = await runIos(ctx, "xcode-select", ["--print-path"], selectFix, {
        quiet: true,
      });
      if (ctx.dryRun) return "Would check the active developer directory.";
      if (!stdout.trim() || stdout.includes("/CommandLineTools"))
        throw new IosError("The selected directory must belong to full Xcode.");
      return stdout.trim();
    }),
    await check("Xcode version", selectFix, async () => {
      const { stdout } = await runIos(ctx, "xcodebuild", ["-version"], selectFix, { quiet: true });
      return ctx.dryRun ? "Would check the Xcode version." : stdout.trim();
    }),
    await check("NitroUI CLI", nitroFix, async () => {
      await runIos(ctx, "nitro-ui", ["--help"], nitroFix, {
        quiet: true,
      });
      return ctx.dryRun ? "Would check the NitroUI CLI." : "The NitroUI CLI is available.";
    }),
    await check("Xcode project and scheme", projectFix, async () => {
      const container = containerArgs(ctx);
      if (!ctx.dryRun && !(await stat(container[1]).catch(() => undefined))?.isDirectory()) {
        throw new IosError("The configured Xcode project or workspace directory is missing.");
      }
      const { stdout } = await runIos(
        ctx,
        "xcodebuild",
        [...container, "-list", "-json", "-skipPackageUpdates"],
        projectFix,
        { quiet: true, env: ctx.profile.env },
      );
      if (ctx.dryRun) return `Would check scheme ${ios.scheme}.`;
      const root = record(parseXcodeJson(stdout, "-list"));
      const schemes = record(
        root?.[container[0] === "-workspace" ? "workspace" : "project"],
      )?.schemes;
      if (!Array.isArray(schemes) || !schemes.includes(ios.scheme)) {
        throw new IosError(`Xcode did not list scheme ${ios.scheme}.`);
      }
      return `Found shared scheme ${ios.scheme}.`;
    }),
  ];

  let teamId: string | undefined;
  checks.push(
    await check("Apple Developer team", signingFix, async () => {
      teamId = await resolveTeamId(ctx);
      return ctx.dryRun ? `Would use team ${teamId}.` : `Using team ${teamId}.`;
    }),
  );
  const identityFix =
    "Unlock your login Keychain and enable automatic signing for the configured team.";
  checks.push(
    await check("Distribution signing", identityFix, async () => {
      const { stdout } = await runIos(
        ctx,
        "security",
        ["find-identity", "-v", "-p", "codesigning"],
        identityFix,
        { quiet: true },
      );
      if (ctx.dryRun) return "Would check for a local distribution signing identity.";
      const identities = stdout
        .split("\n")
        .filter((line) => /"(?:Apple|iPhone) Distribution:/.test(line));
      if (identities.some((line) => !teamId || line.includes(`(${teamId})`)))
        return "Found a valid distribution signing identity.";
      return "Xcode automatic signing will request a distribution identity if needed using -allowProvisioningUpdates.";
    }),
  );

  const ascVersion = await check("App Store Connect CLI", ascFix, async () => {
    const { stdout } = await runIos(ctx, "asc", ["version"], ascFix, { quiet: true });
    return ctx.dryRun ? "Would check the asc version." : stdout.trim();
  });
  checks.push(ascVersion);

  const ref = ios.appStoreConnect?.apiKey?.privateKey;
  if (ref) {
    const fix =
      "Run nitro-ship credentials --platform ios to check or import the configured .p8 key.";
    checks.push(
      await check("App Store Connect key reference", fix, async () => {
        if (ctx.dryRun) return "Would check the configured .p8 key reference.";
        if (!(await withIosFileError(ctx.secrets.has(ref), fix)))
          throw new IosError("The configured .p8 key reference is unavailable.");
        return "The configured .p8 key reference is available.";
      }),
    );
  }

  if (ctx.dryRun) {
    checks.push({
      name: "App Store Connect access (network)",
      ok: true,
      message: "Skipped authentication validation and app lookup under --dry-run.",
    });
  } else if (ascVersion.ok) {
    const fix =
      "Check your API key or asc login profile and the app's bundle ID in App Store Connect.";
    checks.push(
      await check("App Store Connect access (network)", fix, async () => {
        const asc = await ascRunner(ctx);
        try {
          await asc(["auth", "status", "--validate", "--output", "json"], fix);
        } catch (error) {
          // asc validates every stored profile here. The app lookup validates a configured SecretRef.
          if (!ref) throw error;
          ctx.log.warn(
            "asc reported a failed stored profile. Use asc auth status --validate to inspect its local profiles.",
          );
        }
        const id = await appId(ctx, asc, true);
        return `Verified access to ${ios.bundleIdentifier} (Apple ID ${id}).`;
      }),
    );
  }
  return checks;
}
