import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { management, prefixed, sha256Hex, type ManagementOperation } from "nitro-blocks-cloud-contract";
import type { CliDependencies } from "../cli.ts";
import { protectSecretEnv } from "../core/child-env.ts";
import { loadConfig } from "../core/config.ts";
import { ShipError, errorMessage } from "../core/errors.ts";
import type { Output } from "../core/logger.ts";
import { Redactor } from "../core/redaction.ts";
import { createSecretRunner } from "../core/runner.ts";
import { createSecretFile, createSecretStore } from "../core/secrets.ts";
import { resolveCloudToken } from "./credentials.ts";

const commands = {
  "projects list": "projects_list",
  "projects create": "projects_create",
  "projects rename": "projects_rename",
  "apps list": "apps_list",
  "apps register": "apps_register",
  "apps ingest-key": "apps_ingest_key",
  "ota get": "ota_server_get",
  "ota set": "ota_server_set",
  "ota sync": "ota_sync",
  "tokens list": "tokens_list",
  "tokens create": "tokens_create",
  "tokens revoke": "tokens_revoke",
  "builds list": "builds_list",
  "builds get": "build_get",
  "submissions list": "submissions_list",
  "updates list": "updates_list",
  "updates get": "update_get",
  "health get": "health_get",
  "crashes list": "crashes_list",
  "crashes get": "crash_get",
  "privacy get": "privacy_get",
} as const satisfies Record<string, ManagementOperation>;

const usage = `nitro-ship cloud <resource> <action> [--json]
  projects list | create --name <name> | rename --name <name>
  apps list | register --bundle-id <id> --platform ios|android | ingest-key --app <id>
  ota get --app <id> | set --app <id> (--server <origin> | --clear) --channels <a,b> | sync
  tokens list | create --name <name> --scopes <a,b> [--save-token <file>] | revoke --token-id <id>
  tokens prepare --save-token <file>   Generate a local token and print only its digest for MCP
  builds list [--platform <platform>] [--status <status>] | get --build <id>
  submissions list
  updates list | get --update <id>
  health get
  crashes list | get --app <id> --group <id>
  privacy get

  --project <id>   Override cloud.projectId for a project command
  --account        Target account tokens even when cloud.projectId is set
  --config <path>  Read the Cloud block from this nitro-ship.json
  --url <origin>   Use an explicitly supplied origin with NITRO_CLOUD_TOKEN
  --json           Write the result as one JSON value

nitro-ship mcp [--config <path> | --url <origin>]
  Proxy Nitro Cloud tools over stdio.`;

const flags = {
  config: { type: "string" },
  url: { type: "string" },
  json: { type: "boolean" },
  help: { type: "boolean", short: "h" },
} as const;

const cloudFlags = {
  ...flags,
  project: { type: "string" },
  account: { type: "boolean" },
  name: { type: "string" },
  platform: { type: "string" },
  "bundle-id": { type: "string" },
  app: { type: "string" },
  server: { type: "string" },
  clear: { type: "boolean" },
  channels: { type: "string" },
  scopes: { type: "string" },
  "token-id": { type: "string" },
  "save-token": { type: "string" },
  build: { type: "string" },
  update: { type: "string" },
  group: { type: "string" },
  status: { type: "string" },
} as const;

async function connection(
  options: { config?: string; url?: string },
  cwd: string,
  deps: CliDependencies,
  redactor: Redactor,
  output: Output,
) {
  const env = deps.env ?? process.env;
  const configPath = options.config && resolve(cwd, options.config);
  const root = configPath ? dirname(configPath) : cwd;
  const config =
    options.url && !configPath
      ? undefined
      : await (deps.loadConfig ?? loadConfig)(root, configPath || undefined);
  const value = options.url ?? config?.cloud?.url;
  const origin = value && URL.parse(value);
  if (
    !origin ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    (origin.protocol !== "https:" &&
      !(
        origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
      ))
  ) {
    throw new ShipError(
      "CONFIG",
      "Set an HTTPS Cloud origin in cloud.url or pass --url. HTTP is allowed on loopback.",
    );
  }
  if (options.url && !env.NITRO_CLOUD_TOKEN)
    throw new ShipError("SECRET", "With --url, provide NITRO_CLOUD_TOKEN.");
  protectSecretEnv(config);
  const secrets =
    deps.secrets ??
    createSecretStore({
      root,
      env,
      register: (value) => redactor.add(value),
      runner:
        deps.runner ??
        createSecretRunner({
          cwd: root,
          redactor,
          dryRun: false,
          stdout: output.stderr,
          stderr: output.stderr,
        }),
    });
  const token = await resolveCloudToken(config?.cloud, secrets, env);
  if (!token) throw new ShipError("SECRET", "Set NITRO_CLOUD_TOKEN or configure cloud.token.");
  redactor.add(token);
  const fetchImpl = deps.cloud?.fetch ?? fetch;
  const call = (input: string | URL | Request, init?: RequestInit) =>
    fetchImpl(input instanceof Request ? input.url : input, {
      ...init,
      redirect: "error",
      signal: init?.signal ?? AbortSignal.timeout(30_000),
    });
  return { origin, token, projectId: config?.cloud?.projectId, call };
}

async function requestCloud(
  client: Awaited<ReturnType<typeof connection>>,
  name: ManagementOperation,
  input: Record<string, unknown>,
): Promise<unknown> {
  const spec = management[name];
  const parsed = spec.input.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path.join(".");
    throw new ShipError(
      "USAGE",
      `Check ${field || "the supplied options"} for this Cloud command.`,
    );
  }
  const fields: Record<string, unknown> = { ...parsed.data };
  const path = spec.path.replace(/:(\w+)/g, (_, field: string) => {
    const part = encodeURIComponent(String(fields[field]));
    delete fields[field];
    return part;
  });
  const url = new URL(`/api/v1${path}`, client.origin);
  const query = spec.method === "GET" || spec.method === "DELETE";
  if (query)
    for (const [field, value] of Object.entries(fields)) url.searchParams.set(field, String(value));
  const response = await client
    .call(url, {
      method: spec.method,
      headers: { authorization: `Bearer ${client.token}`, "content-type": "application/json" },
      body: query ? undefined : JSON.stringify(fields),
    })
    .catch(() => {
      throw new ShipError("COMMAND", "Could not reach Nitro Cloud.");
    });
  const result = (await response.json().catch(() => null)) as { error?: unknown } | null;
  if (!response.ok) {
    const error = result && typeof result.error === "string" ? ` ${result.error}` : "";
    throw new ShipError("COMMAND", `Nitro Cloud returned HTTP ${response.status}.${error}`);
  }
  return result;
}

export async function runCloudCli(
  argv: string[],
  root: string,
  deps: CliDependencies,
  output: Output,
  redactor: Redactor,
): Promise<number> {
  const [command, ...args] = argv;
  const json = command === "cloud" && args.includes("--json");
  const write = (value: unknown) =>
    output.stdout(`${redactor.redact(JSON.stringify(value, null, json ? undefined : 2))}\n`);
  try {
    if (command === "mcp") {
      const { values } = parseArgs({
        args,
        options: { config: flags.config, url: flags.url, help: flags.help },
      });
      if (values.help) output.stdout(`${usage}\n`);
      else {
        const { origin, token, call } = await connection(values, root, deps, redactor, output);
        const { proxyMcp } = await import("./mcp.ts");
        await proxyMcp(new URL("/mcp", origin), token, call);
      }
      return 0;
    }
    const { values, positionals } = parseArgs({
      args,
      options: cloudFlags,
      allowPositionals: true,
    });
    if (values.help || positionals.length === 0) {
      if (json) write({ ok: true, command, result: usage });
      else output.stdout(`${usage}\n`);
      return 0;
    }
    const action = positionals.join(" ");
    const saveTo = values["save-token"];
    if (action === "tokens prepare") {
      if (!saveTo || Object.keys(values).some((flag) => flag !== "save-token" && flag !== "json")) {
        throw new ShipError("USAGE", "Use tokens prepare --save-token <file> [--json].");
      }
      const result = { tokenHash: await prepareToken(root, saveTo) };
      write(json ? { ok: true, command, result } : result);
      return 0;
    }
    const name = Object.hasOwn(commands, action)
      ? commands[action as keyof typeof commands]
      : undefined;
    if (!name) throw new ShipError("USAGE", "Unknown Cloud command. See nitro-ship cloud --help.");
    if (values.account && (!name.startsWith("tokens_") || values.project)) {
      throw new ShipError("USAGE", "Use --account for account tokens without --project.");
    }
    if (
      (values.clear && (name !== "ota_server_set" || values.server !== undefined)) ||
      (saveTo !== undefined && (name !== "tokens_create" || !saveTo))
    ) {
      throw new ShipError("USAGE", "Check --clear or --save-token for this Cloud command.");
    }
    const client = await connection(values, root, deps, redactor, output);
    const shape = management[name].input.shape;
    const projectId =
      !values.account && "projectId" in shape
        ? (values.project ?? client.projectId)
        : values.project;
    const fields = {
      projectId,
      name: values.name,
      platform: values.platform,
      bundleId: values["bundle-id"],
      appId: values.app,
      server: values.clear ? null : values.server,
      channels: csv(values.channels),
      scopes: csv(values.scopes),
      tokenId: values["token-id"],
      buildId: values.build,
      updateId: values.update,
      groupId: values.group,
      status: values.status,
    };
    const input = Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value !== undefined),
    );
    if (saveTo) {
      if (!management.tokens_create.input.safeParse(input).success)
        throw new ShipError("USAGE", "Check the token name, scopes and project.");
      input.tokenHash = await prepareToken(root, saveTo);
    }
    const result = await requestCloud(client, name, input);
    write(json ? { ok: true, command, result } : result);
    return 0;
  } catch (error) {
    const message = redactor.redact(errorMessage(error)).replace(/nct_[0-9a-z]{40}/g, "[redacted]");
    if (json)
      write({
        ok: false,
        command,
        code: error instanceof ShipError ? error.code : "USAGE",
        error: message,
      });
    else output.stderr(`${message}\n`);
    return 1;
  }
}

function csv(value: string | undefined): string[] | undefined {
  return value?.split(",").map((part) => part.trim());
}

async function prepareToken(root: string, file: string): Promise<string> {
  const token = prefixed("nct_", 40);
  await createSecretFile(root, file, token);
  return sha256Hex(token);
}
