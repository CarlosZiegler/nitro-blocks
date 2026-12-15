import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { configFilename, loadConfig, parseConfig } from "nitro-blocks-ship";
import { shipCloudConfig } from "../observe/local-config.ts";

const app = fileURLToPath(new URL("../", import.meta.url));
const args = process.argv.slice(2);
const reportingCommands = ["build", "submit", "release", "update", "doctor", "cloud", "mcp"];
const configCommands = [...reportingCommands, "credentials", "version", "devices"];
// A private, git-ignored copy of nitro-ship.json with your own account identifiers.
// NITRO_EXAMPLE_SHIP_LOCAL_CONFIG points at another file (the tests use it).
const localConfig = resolve(
  app,
  process.env.NITRO_EXAMPLE_SHIP_LOCAL_CONFIG || "nitro-ship.local.json",
);
let scratch;

function acceptsConfig() {
  const command = args[0];
  if (
    !configCommands.includes(command) ||
    args.some((arg) => /^--(?:config|url)(?:=|$)|^--help$|^-h$/.test(arg))
  ) {
    return false;
  }
  // Nitro Ship requires the default config path for these. Leave invalid flags to Nitro Ship.
  const { values } = parseArgs({
    args,
    options: { platform: { type: "string" }, set: { type: "string" }, build: { type: "string" } },
    strict: false,
  });
  if (command === "version" && (values.set !== undefined || values.build !== undefined)) return false;
  if (command === "credentials" && values.platform === "android") return false;
  return true;
}

/** Returns the path to pass as --config, or nothing to let Nitro Ship read nitro-ship.json. */
async function configPath() {
  if (!acceptsConfig()) return;
  const base = existsSync(localConfig) ? localConfig : undefined;
  const cloud = reportingCommands.includes(args[0]) ? await shipCloudConfig() : undefined;
  if (!cloud) return base;

  const config = await loadConfig(app, base ?? configFilename).catch(() => undefined);
  // Let Nitro Ship report a missing or invalid config.
  if (!config) return base;
  // Cloud management resolves file references next to its config. Keep them app-relative
  // even when using a temporary copy of the merged config.
  if (cloud.token && typeof cloud.token.file === "string" && !isAbsolute(cloud.token.file)) {
    cloud.token = { file: resolve(app, cloud.token.file) };
  }
  scratch = await mkdtemp(join(tmpdir(), "nitro-example-ship-"));
  const path = join(scratch, "nitro-ship.json");
  await writeFile(path, JSON.stringify(parseConfig({ ...config, cloud })), { mode: 0o600 });
  return path;
}

try {
  const path = await configPath();
  if (path) args.push("--config", path);
  const child = spawn("nitro-ship", args, { cwd: app, stdio: "inherit" });
  const interrupt = () => child.kill("SIGINT");
  const terminate = () => child.kill("SIGTERM");
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", terminate);
  try {
    process.exitCode = await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code, signal) => resolve(code ?? (signal === "SIGINT" ? 130 : 1)));
    });
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", terminate);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (scratch) await rm(scratch, { recursive: true, force: true });
}
