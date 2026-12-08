import { resolve } from "node:path";
import { parseCliArgs, usage } from "./core/args.ts";
import type { CliArgs } from "./core/args.ts";
import { protectSecretEnv } from "./core/child-env.ts";
import { runCommand } from "./core/commands.ts";
import { loadConfig, resolveProfile } from "./core/config.ts";
import { withContext } from "./core/context.ts";
import { genericChecks, platformChecks, resolveNitroUi } from "./core/doctor.ts";
import { errorMessage, ShipError } from "./core/errors.ts";
import { init } from "./core/init.ts";
import { createLogger, terminalOutput } from "./core/logger.ts";
import type { Output } from "./core/logger.ts";
import { providers as defaultProviders } from "./core/providers.ts";
import type { Providers } from "./core/providers.ts";
import { Redactor } from "./core/redaction.ts";
import { createRunner, createSecretRunner } from "./core/runner.ts";
import type { PlannedCommand } from "./core/runner.ts";
import { createSecretStore } from "./core/secrets.ts";
import type { BytecodeBundler } from "./ota/bundle.ts";
import type { FetchLike } from "./ota/client.ts";
import type { DoctorCheck, Logger, Runner, SecretStore, ShipConfig } from "./core/types.ts";

export interface CliDependencies {
  root?: string;
  providers?: Providers;
  runner?: Runner;
  secrets?: SecretStore;
  output?: Output;
  interactive?: boolean;
  loadConfig?: (root: string, name?: string) => Promise<ShipConfig>;
  /** When set, update reads only this environment. Tests use it to avoid the login Keychain. */
  env?: NodeJS.ProcessEnv;
  ota?: { bundle?: BytecodeBundler; fetch?: FetchLike };
  cloud?: { fetch?: FetchLike };
}

export async function main(argv: string[], supplied?: CliDependencies): Promise<number> {
  const interrupt = supplied === undefined ? new AbortController() : undefined;
  const dependencies = supplied ?? {};
  const root = resolve(dependencies.root ?? process.cwd());
  const output = dependencies.output ?? terminalOutput;
  const redactor = new Redactor();
  // Reset to the reserved names until nitro-ship.json says which variables hold secrets.
  protectSecretEnv();
  if (argv[0] === "cloud" || argv[0] === "mcp") {
    const { runCloudCli } = await import("./cloud/commands.ts");
    return runCloudCli(argv, root, dependencies, output, redactor);
  }
  const plan: PlannedCommand[] = [];
  let args: CliArgs | undefined;
  let json = argv.includes("--json");
  try {
    args = parseCliArgs(argv);
    json = args.json;
    const log = createLogger(output, redactor, json);

    if (args.command === "help") {
      if (json) printJson(output, redactor, { ok: true, command: "help", result: usage });
      else output.stdout(`${usage}\n`);
      return 0;
    }

    const onCommand = (command: PlannedCommand) => {
      if (args?.dryRun) plan.push(command);
      log.step(`${args?.dryRun ? "Would run" : "Run"} ${JSON.stringify(command)}`);
    };
    const result = await execute(
      args,
      root,
      dependencies,
      output,
      log,
      redactor,
      onCommand,
      interrupt,
    );
    const ok = result.ok;
    if (json) {
      printJson(output, redactor, {
        ok,
        command: args.command,
        result: result.data,
        ...(args.dryRun && { plan }),
      });
    }
    return ok ? 0 : 1;
  } catch (error) {
    const message = errorMessage(error);
    if (json) {
      printJson(output, redactor, {
        ok: false,
        command: args?.command,
        code: error instanceof ShipError ? error.code : "UNEXPECTED",
        error: message,
        ...(args?.dryRun && { plan }),
      });
    } else {
      createLogger(output, redactor).error(message);
    }
    return 1;
  }
}

async function execute(
  args: CliArgs,
  root: string,
  dependencies: CliDependencies,
  output: Output,
  log: Logger,
  redactor: Redactor,
  onCommand: (command: PlannedCommand) => void,
  interrupt?: AbortController,
): Promise<{ ok: boolean; data: unknown }> {
  if (args.command === "init") {
    const config = await init(root, args);
    if (args.dryRun && !args.json) output.stdout(`${JSON.stringify(config, null, 2)}\n`);
    else if (!args.dryRun) log.success("Created nitro-ship.json");
    return { ok: true, data: config };
  }

  const checks = args.command === "doctor" ? await genericChecks(root) : undefined;
  let config: ShipConfig;
  try {
    config = await (dependencies.loadConfig ?? loadConfig)(root, args.configPath);
  } catch (error) {
    if (!checks) throw error;
    checks.push({
      name: "config",
      ok: false,
      message: errorMessage(error),
      fix: "Run init or fix nitro-ship.json.",
    });
    return reportChecks(log, checks);
  }
  // Before any child process starts: none of them may inherit a configured secret variable.
  protectSecretEnv(config);
  checks?.push({ name: "config", ok: true, message: "nitro-ship.json is valid." });

  let resolved: ReturnType<typeof resolveProfile>;
  try {
    resolved = resolveProfile(config, args.profileName);
  } catch (error) {
    if (!checks) throw error;
    checks.push({
      name: "profile",
      ok: false,
      message: errorMessage(error),
      fix: "Choose an existing --profile or define it in nitro-ship.json.",
    });
    return reportChecks(log, checks);
  }
  checks?.push({ name: "profile", ok: true, message: args.profileName });

  const runnerSettings = {
    cwd: root,
    dryRun: args.dryRun,
    signal: interrupt?.signal,
    verbose: args.verbose,
    redactor,
    onCommand,
    stdout: args.json ? output.stderr : output.stdout,
    stderr: output.stderr,
  };
  const secrets =
    dependencies.secrets ??
    createSecretStore({
      root,
      runner: dependencies.runner ?? createSecretRunner(runnerSettings),
      register: (value) => redactor.add(value),
      dryRun: args.dryRun,
    });
  const nitroUi = await resolveNitroUi(root);
  const localRunner = createRunner({ ...runnerSettings, env: resolved.profile.env });
  const runner =
    dependencies.runner ??
    ({
      run: (command, argv, options) =>
        localRunner.run(command === "nitro-ui" && nitroUi ? nitroUi : command, argv, options),
    } satisfies Runner);
  const providers = dependencies.providers ?? defaultProviders;
  const interactive = dependencies.interactive ?? Boolean(process.stdin.isTTY);
  return withContext(
    { root, config, profileName: args.profileName, runner, secrets, log, dryRun: args.dryRun },
    async (ctx) => {
      if (checks) {
        const selected = args.platform === "all" ? undefined : args.platform;
        return reportChecks(log, [...checks, ...(await platformChecks(ctx, selected, providers))]);
      }
      return {
        ok: true,
        data: await runCommand(args, ctx, providers, interactive, {
          env: dependencies.env ?? process.env,
          bundle: dependencies.ota?.bundle,
          fetchImpl: dependencies.ota?.fetch,
          cloudFetch: dependencies.cloud?.fetch,
          redactor,
        }),
      };
    },
    interrupt,
  );
}

function reportChecks(log: Logger, checks: DoctorCheck[]): { ok: boolean; data: DoctorCheck[] } {
  for (const check of checks) {
    const line = `${check.name} — ${check.message}${check.fix ? ` Fix: ${check.fix}` : ""}`;
    if (check.ok) log.success(line);
    else log.error(line);
  }
  return { ok: checks.every((check) => check.ok), data: checks };
}

function printJson(output: Output, redactor: Redactor, data: unknown): void {
  output.stdout(
    `${JSON.stringify(data, (_key, value: unknown) => (typeof value === "string" ? redactor.redact(value) : value))}\n`,
  );
}
