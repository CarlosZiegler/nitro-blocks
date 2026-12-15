import { readFile, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { ShipError, hasErrorCode } from "./errors.ts";
import { exists, isInside, writeAtomic } from "./files.ts";
import { readKeychain, writeKeychain } from "./keychain.ts";
import type { Runner, SecretRef, SecretStore } from "./types.ts";

export interface SecretStoreSettings {
  root: string;
  runner: Runner;
  register: (value: string) => void;
  dryRun?: boolean;
  env?: NodeJS.ProcessEnv;
}

const dryRunValue = "<dry-run-secret>";

export function createSecretStore({
  root,
  runner,
  register,
  dryRun = false,
  env = process.env,
}: SecretStoreSettings): SecretStore {
  async function get(ref: SecretRef): Promise<string> {
    if (dryRun) {
      register(dryRunValue);
      return dryRunValue;
    }

    let value: string | undefined;
    if ("keychain" in ref) {
      value = await readKeychain(runner, ref.keychain);
    } else if ("op" in ref) {
      const result = await runner.run("op", ["read", ref.op, "--no-newline"], { quiet: true });
      if (result.code !== 0) {
        throw new ShipError(
          "SECRET",
          "Cannot read the 1Password reference. Check the item and authorize the 1Password CLI.",
        );
      }
      value = result.stdout;
    } else if ("env" in ref) {
      value = env[ref.env];
      if (!value)
        throw new ShipError(
          "SECRET",
          `Set the ${ref.env} environment variable before running nitro-ship.`,
        );
    } else {
      const path = await secretPath(root, ref.file);
      try {
        value = await readFile(path, "utf8");
      } catch {
        throw new ShipError(
          "SECRET",
          `Cannot read secret file ${path}. Check the path and its permissions.`,
        );
      }
    }

    if (!value)
      throw new ShipError(
        "SECRET",
        "The configured secret is empty. Populate the reference and try again.",
      );
    register(value);
    return value;
  }

  async function set(ref: SecretRef, value: string): Promise<void> {
    if (!value) throw new ShipError("SECRET", "Provide a non-empty secret.");
    register(value);
    if ("keychain" in ref) {
      if (!dryRun) await writeKeychain(runner, ref.keychain, value);
    } else if ("file" in ref) {
      if (dryRun) return;
      const path = await secretPath(root, ref.file);
      try {
        await writeAtomic(path, value, 0o600);
      } catch {
        throw new ShipError(
          "SECRET",
          `Cannot write secret file ${path}. Check its parent directory and permissions.`,
        );
      }
    } else {
      throw new ShipError(
        "SECRET",
        "Set this secret in its environment or 1Password. nitro-ship can write Keychain and file references.",
      );
    }
  }

  return {
    get,
    set,
    async has(ref) {
      try {
        await get(ref);
        return true;
      } catch (error) {
        if (error instanceof ShipError) return false;
        throw error;
      }
    },
  };
}

export async function createSecretFile(root: string, file: string, value: string): Promise<void> {
  const path = await secretPath(root, file);
  try {
    await writeFile(path, value, { flag: "wx", mode: 0o600 });
  } catch {
    throw new ShipError("SECRET", "Cannot create the secret file. Choose a new path in a writable directory.");
  }
}

async function secretPath(root: string, file: string): Promise<string> {
  const requested = resolve(root, file);
  try {
    const workspace = await repositoryRoot(await realpath(root));
    const directory = await realpath(dirname(requested));
    const path = join(directory, basename(requested));
    const target = await realpath(path).catch((error: unknown) => {
      if (hasErrorCode(error, "ENOENT")) return path;
      throw error;
    });
    if (isInside(workspace, path) || isInside(workspace, target)) {
      throw new ShipError(
        "SECRET",
        "Move the secret file outside the app repository and update its file reference.",
      );
    }
    return path;
  } catch (error) {
    if (error instanceof ShipError) throw error;
    throw new ShipError(
      "SECRET",
      `Cannot resolve secret file ${requested}. Check its parent directory and permissions.`,
    );
  }
}

async function repositoryRoot(root: string): Promise<string> {
  for (let directory = root; ; directory = dirname(directory)) {
    if (await exists(join(directory, ".git"))) return directory;
    if (directory === dirname(directory)) return root;
  }
}
