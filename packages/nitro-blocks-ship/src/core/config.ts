import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { androidConfig, iosConfig, shipConfig } from "./config-validation.ts";
import { ShipError, hasErrorCode } from "./errors.ts";
import type { AndroidConfig, IosConfig, Profile, ShipConfig } from "./types.ts";

export const configFilename = "nitro-ship.json";

export function parseConfig(value: unknown): ShipConfig {
  shipConfig(value, "$");
  const config = value as ShipConfig;
  for (const name of Object.keys(config.profiles)) resolveProfile(config, name);
  return config;
}

export async function loadConfig(root: string, name = configFilename): Promise<ShipConfig> {
  const path = resolve(root, name);
  let source: string;
  try {
    source = await readFile(path, "utf8");
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) {
      throw new ShipError(
        "CONFIG",
        name === configFilename
          ? `No ${configFilename} in ${root}. Run nitro-ship init from the app directory.`
          : `No configuration file at ${path}. Check --config.`,
      );
    }
    throw new ShipError(
      "CONFIG",
      `Cannot read ${path}. Check the file permissions.`,
    );
  }

  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch (error) {
    const location =
      error instanceof Error
        ? error.message.match(/line \d+ column \d+|position \d+/)?.[0]
        : undefined;
    throw new ShipError(
      "CONFIG",
      `$ in ${name}: invalid JSON${location ? ` near ${location}` : ""}. Check the JSON syntax.`,
    );
  }
  return parseConfig(data);
}

export interface ResolvedProfile {
  profile: Profile;
  ios?: IosConfig;
  android?: AndroidConfig;
}

export function resolveProfile(config: ShipConfig, name: string): ResolvedProfile {
  const path = `$.profiles[${JSON.stringify(name)}]`;
  if (!Object.hasOwn(config.profiles, name)) {
    throw new ShipError(
      "CONFIG",
      `${path}: profile is missing. Choose one of ${Object.keys(config.profiles).join(", ")}.`,
    );
  }
  const profile = config.profiles[name];
  // Overrides are shallow. Credential objects and arrays are replaced as a unit.
  const ios = profile.ios ? { ...config.ios, ...profile.ios } : config.ios;
  const android = profile.android ? { ...config.android, ...profile.android } : config.android;
  if (ios) iosConfig(ios, `${path}.ios`);
  if (android) androidConfig(android, `${path}.android`);
  return {
    profile: {
      ...profile,
      autoIncrement: profile.autoIncrement ?? profile.distribution === "store",
    },
    ios: ios as IosConfig | undefined,
    android: android as AndroidConfig | undefined,
  };
}
