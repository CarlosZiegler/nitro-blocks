import { tokenPattern } from "nitro-blocks-cloud-contract";
import type { CloudConfig, SecretStore } from "../core/types.ts";

export async function resolveCloudToken(
  cloud: Pick<CloudConfig, "token"> | undefined,
  secrets: SecretStore,
  env: NodeJS.ProcessEnv,
): Promise<string | undefined> {
  const token = (
    env.NITRO_CLOUD_TOKEN ||
    (cloud?.token && (await secrets.get(cloud.token)))
  )?.trim();
  return token && tokenPattern.test(token) ? token : undefined;
}
