import type { AndroidConfig, Context } from "../core/types.ts";
import { AndroidShipError, isFile, outsideRepo, readSecret } from "./shared.ts";

export type KeystoreRefs = NonNullable<AndroidConfig["keystore"]>;

export async function keystorePath(ctx: Context, path: string): Promise<string> {
  const resolved = await outsideRepo(ctx, path, "the upload keystore");
  if (!(await isFile(resolved))) {
    throw new AndroidShipError(
      "ANDROID_KEYSTORE",
      "Restore the upload keystore or update its path secret reference.",
    );
  }
  return resolved;
}

export async function readKeystore(ctx: Context, refs?: KeystoreRefs) {
  if (!refs?.keyAlias) {
    throw new AndroidShipError(
      "ANDROID_KEYSTORE_CONFIG",
      "Run nitro-ship credentials --platform android or configure android.keystore.",
    );
  }
  const [path, storePassword, keyPassword] = await Promise.all([
    readSecret(ctx, refs.path, "upload keystore path"),
    readSecret(ctx, refs.storePassword, "keystore password"),
    readSecret(ctx, refs.keyPassword, "upload key password"),
  ]);
  return { path: await keystorePath(ctx, path), storePassword, keyPassword };
}
