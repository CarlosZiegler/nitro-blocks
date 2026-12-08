import { spawn } from "node:child_process";
import { childEnv } from "./child-env.ts";
import { errorMessage, ShipError } from "./errors.ts";
import type { Redactor } from "./redaction.ts";
import type { RunOptions, Runner, RunResult } from "./types.ts";

export interface PlannedCommand {
  command: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
  stdin?: "[REDACTED]";
}

export interface RunnerSettings {
  redactor: Redactor;
  dryRun?: boolean;
  signal?: AbortSignal;
  verbose?: boolean;
  cwd?: string;
  env?: Record<string, string>;
  onCommand?: (plan: PlannedCommand) => void;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
}

export function createRunner(settings: RunnerSettings): Runner {
  return createProcessRunner(settings, false);
}

/** For SecretStore only. Captures private output without forwarding it to any log. */
export function createSecretRunner(settings: RunnerSettings): Runner {
  return createProcessRunner(settings, true);
}

function createProcessRunner(settings: RunnerSettings, privateOutput: boolean): Runner {
  const { redactor } = settings;
  return {
    async run(command, args, options = {}) {
      const cwd = options.cwd ?? settings.cwd;
      const env = { ...settings.env, ...options.env };
      redactor.add(...(options.redact ?? []));

      if (settings.dryRun || settings.verbose) {
        const plan: PlannedCommand = {
          command: redactor.redact(command),
          args: args.map((arg) => redactor.redact(arg)),
          cwd: cwd && redactor.redact(cwd),
        };
        if (Object.keys(env).length) {
          plan.env = Object.fromEntries(
            Object.entries(env).map(([key, value]) => [
              redactor.redact(key),
              settings.env &&
              Object.hasOwn(settings.env, key) &&
              !Object.hasOwn(options.env ?? {}, key)
                ? redactor.redact(value)
                : "[REDACTED]",
            ]),
          );
        }
        if (options.input !== undefined) plan.stdin = "[REDACTED]";
        if (settings.onCommand) {
          settings.onCommand(plan);
        } else {
          const write = settings.stderr ?? ((text: string) => process.stderr.write(text));
          write(`${settings.dryRun ? "Would run" : "Run"} ${JSON.stringify(plan)}\n`);
        }
      }

      if (settings.dryRun) return { code: 0, stdout: "", stderr: "" };
      const capture = privateOutput || options.quiet;
      const stdout = capture
        ? undefined
        : (settings.stdout ?? ((text) => process.stdout.write(text)));
      const stderr = capture
        ? undefined
        : (settings.stderr ?? ((text) => process.stderr.write(text)));
      return runProcess(
        command,
        args,
        { ...options, cwd, env, signal: settings.signal },
        redactor,
        privateOutput,
        stdout,
        stderr,
      );
    },
  };
}

/**
 * The sanitized child environment, also without any variable whose value is a secret nitro-ship
 * has read. Children get secrets only through files or stdin.
 */
function inheritedEnv(redactor: Redactor): NodeJS.ProcessEnv {
  return childEnv((value) => !redactor.isSecret(value));
}

function runProcess(
  command: string,
  args: string[],
  options: RunOptions & { signal?: AbortSignal },
  redactor: Redactor,
  privateOutput: boolean,
  writeStdout?: (text: string) => void,
  writeStderr?: (text: string) => void,
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const fail = (error: unknown) =>
      reject(
        new ShipError(
          "COMMAND",
          `Cannot run ${redactor.redact(command)}. Check the executable and working directory (${redactor.redact(errorMessage(error))}).`,
        ),
      );

    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(command, args, {
        cwd: options.cwd,
        env: { ...inheritedEnv(redactor), ...options.env },
        stdio: ["pipe", "pipe", "pipe"],
        shell: false,
        signal: options.signal,
      });
    } catch (error) {
      fail(error);
      return;
    }

    const stdout = collect(child.stdout, redactor, writeStdout);
    const stderr = collect(child.stderr, redactor, writeStderr);
    child.once("error", fail);
    child.stdin?.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "EPIPE" && error.code !== "ERR_STREAM_DESTROYED") fail(error);
    });
    child.stdin?.end(options.input);
    child.once("close", (code, signal) => {
      const output = stdout();
      const errors = stderr();
      const result = {
        code: code ?? 1,
        stdout: privateOutput ? output : redactor.redact(output),
        stderr: privateOutput ? errors : redactor.redact(errors),
      };
      if (signal && !privateOutput) result.stderr += `\nProcess stopped by ${signal}.\n`;
      resolve(result);
    });
  });
}

function collect(
  stream: NodeJS.ReadableStream | null,
  redactor: Redactor,
  write?: (text: string) => void,
): () => string {
  const chunks: string[] = [];
  const live = write && redactor.stream(write);
  stream?.setEncoding("utf8").on("data", (chunk: string) => {
    chunks.push(chunk);
    live?.(chunk);
  });
  return () => {
    live?.("", true);
    return chunks.join("");
  };
}
