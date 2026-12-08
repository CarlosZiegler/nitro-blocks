import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { errorMessage } from "./errors.ts";
import type { Providers } from "./providers.ts";
import type { Context, DoctorCheck, Platform } from "./types.ts";

export async function resolveNitroUi(root: string): Promise<string | undefined> {
  for (let directory = root; ; directory = dirname(directory)) {
    const executable = join(directory, "node_modules", ".bin", "nitro-ui");
    const usable = await access(executable, constants.X_OK)
      .then(async () => (await stat(executable)).isFile())
      .catch(() => false);
    if (usable) return executable;
    if (dirname(directory) === directory) return undefined;
  }
}

export async function genericChecks(
  root: string,
  nodeVersion = process.versions.node,
): Promise<DoctorCheck[]> {
  const nodeOk = Number(nodeVersion.split(".")[0]) >= 24;
  const nitroUi = await resolveNitroUi(root);
  return [
    {
      name: "node",
      ok: nodeOk,
      message: `Node ${nodeVersion}`,
      ...(nodeOk ? {} : { fix: "Install and select Node 24 or later." }),
    },
    nitroUi
      ? { name: "nitro-ui", ok: true, message: nitroUi }
      : {
          name: "nitro-ui",
          ok: false,
          message: "No app-local nitro-ui executable found.",
          fix: "Install the app dependencies and add nitro-ui-cli to the app.",
        },
  ];
}

async function checkPlatform(
  ctx: Context,
  platform: Platform,
  check: () => Promise<DoctorCheck[]>,
): Promise<DoctorCheck[]> {
  if (!ctx[platform]) {
    return [
      {
        name: platform,
        ok: false,
        message: `No ${platform} configuration in profile ${ctx.profileName}.`,
        fix: `Add the ${platform} section to nitro-ship.json.`,
      },
    ];
  }
  try {
    return await check();
  } catch (error) {
    return [
      {
        name: platform,
        ok: false,
        message: errorMessage(error),
        fix: `Resolve the ${platform} provider error and rerun doctor.`,
      },
    ];
  }
}

export async function platformChecks(
  ctx: Context,
  selected: Platform | undefined,
  providers: Providers,
): Promise<DoctorCheck[]> {
  const platforms = selected
    ? [selected]
    : (["ios", "android"] as const).filter((platform) => ctx[platform]);
  if (!platforms.length)
    return [
      {
        name: "platform",
        ok: false,
        message: "No platform configured.",
        fix: "Add ios or android to nitro-ship.json.",
      },
    ];
  const checks: DoctorCheck[] = [];
  for (const platform of platforms) {
    checks.push(...(await checkPlatform(ctx, platform, () => providers[platform].doctor(ctx))));
  }
  return checks;
}
