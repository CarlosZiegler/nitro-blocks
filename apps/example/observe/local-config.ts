import { readFile } from "node:fs/promises";
import type { ShipConfig } from "nitro-blocks-ship";

type CloudConfig = NonNullable<ShipConfig["cloud"]>;

interface LocalConfig {
  cloud?: Partial<CloudConfig>;
  observe?: {
    endpoint?: string;
    ingestKeys?: { ios?: string; android?: string };
    requireConsent?: boolean;
  };
}

const localFile = new URL("../nitro-cloud.local.json", import.meta.url);

function parseJson(source: string, label: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    throw new Error(`${label} must contain valid JSON.`);
  }
}

export async function readLocalConfig(env = process.env): Promise<LocalConfig> {
  const override = env.NITRO_EXAMPLE_CLOUD_CONFIG;
  const source = await readFile(override || localFile, "utf8").catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw new Error("Cannot read the local Nitro Cloud configuration. Check file permissions.");
    },
  );
  if (source === undefined) return {};
  const config = parseJson(source, "The local Nitro Cloud configuration");
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("The local Nitro Cloud configuration must be a JSON object.");
  }
  return config as LocalConfig;
}

export async function shipCloudConfig(env = process.env): Promise<CloudConfig | undefined> {
  const { cloud } = await readLocalConfig(env);
  const url = env.NITRO_EXAMPLE_CLOUD_URL ?? cloud?.url;
  const projectId = env.NITRO_EXAMPLE_CLOUD_PROJECT_ID ?? cloud?.projectId;
  if (!url && !projectId && !env.NITRO_EXAMPLE_CLOUD_TOKEN_REF && !cloud?.token) return undefined;
  if (!url || !projectId) {
    throw new Error("Set both the Nitro Cloud URL and project ID for build reporting.");
  }
  const token =
    env.NITRO_EXAMPLE_CLOUD_TOKEN_REF === undefined
      ? cloud?.token
      : (parseJson(
          env.NITRO_EXAMPLE_CLOUD_TOKEN_REF,
          "NITRO_EXAMPLE_CLOUD_TOKEN_REF",
        ) as CloudConfig["token"]);
  return { url, projectId, ...(token !== undefined && { token }) };
}
