import { parseArgs } from "node:util";
import { errorMessage, ShipError } from "./errors.ts";
import { profileNamePattern } from "./config-validation.ts";
import { stagedRolloutTracks } from "./play-release.ts";
import type { Platform, PlayTrack } from "./types.ts";

const commands = [
  "init",
  "doctor",
  "credentials",
  "version",
  "build",
  "submit",
  "release",
  "update",
  "devices",
] as const;
type Command = (typeof commands)[number];

export interface CliArgs {
  command: Command | "help";
  platform?: Platform | "all";
  profileName: string;
  configPath?: string;
  dryRun: boolean;
  verbose: boolean;
  json: boolean;
  yes: boolean;
  force: boolean;
  skipWait: boolean;
  /** credentials --platform ios: plan the removal of stale portal profiles; --yes applies it. */
  repair: boolean;
  /** devices: list (default) or add. */
  devicesAction?: "list" | "add";
  deviceName?: string;
  udid?: string;
  viaUrl: boolean;
  publicUrl?: string;
  listen?: string;
  track?: PlayTrack;
  artifactPath?: string;
  version?: string;
  buildNumber?: string;
  channel?: string;
  rollout?: number;
  server?: string;
  keyId?: string;
  entry?: string;
  fingerprint?: string;
  descriptor?: string;
  bytecode?: string;
  rollback?: string;
  expiresIn?: number;
  message?: string;
  changelog?: string;
  changelogFromGit?: boolean;
  critical?: boolean;
}

export const usage = `nitro-ship <command> [options]

  cloud <resource> <action> [--json] (see cloud --help)
  mcp [--config <path> | --url <origin>]
  init [--force]
  doctor [--platform ios|android]
  credentials --platform ios|android [--repair [--yes]]
  version [--set x.y.z] [--build N]
  build --platform ios|android
  submit --platform ios|android [--path <artifact>] [--skip-wait] [--track <name>] [--rollout <pct>]
  release --platform ios|android|all [--skip-wait] [--track <name>] [--rollout <pct>]
  update --platform ios|android|all --channel <name> --rollout <pct> [--dry-run]
  devices [list|add] [--name <name> --udid <udid> | --via-url [--listen <addr>] [--public-url <url>]]

Credential options
  --repair           iOS: list stale or invalid provisioning profiles for the app; with --yes, delete them

Submission options
  --skip-wait        Upload to App Store Connect without waiting for processing or assigning TestFlight groups
  --track <name>     Android: internal, alpha, beta or production (else android.play.track, else internal).
                     production needs a store profile
  --rollout <pct>    Android: staged rollout percentage from 1 to 100 on beta or production

Device options (iOS ad hoc)
  --name <name>      Device name for devices add
  --udid <udid>      Device UDID for devices add
  --via-url          Serve a registration page and QR code; the device installs a profile that reports its UDID
  --listen <addr>    host:port for the --via-url server (default: this Mac's LAN address, port 8080)
  --public-url <url> URL the device can reach when --via-url runs behind a tunnel

Update options
  --channel <name>   Channel to publish, for example production
  --rollout <pct>    Cohort percentage, an integer from 0 to 100
  --server <origin>  Update server origin (else ota.server or NITRO_OTA_SERVER)
  --key-id <id>      Signing key id (else ota.keyId). A dry run does not need a key
  --entry <path>     App entry, relative to the app root
  --fingerprint <hex> Publish for one recorded store-build fingerprint
  --descriptor <path> Runtime descriptor JSON from the store build
  --bytecode <path>  Store Hermes bytecode, for an embedded rollback
  --rollback <to>    embedded, or the update id to roll back to
  --expires-in <days> Manifest lifetime from 1 to 3650 (default 90)
  --message <text>  Short release summary
  --changelog <file> Read release notes from a UTF-8 text file
  --changelog-from-git Generate scoped release notes and include the source commit
  --critical        Mark the update as critical in signed metadata

Global options
  --profile <name>   Defaults to production
  --config <path>    Read a different config file, relative to the app directory or absolute
                     Unavailable for init, Android credentials, and version with --set or --build
  --dry-run          Print the plan without executing commands or writing project files
  --yes              Use non-interactive credential setup; confirms credentials --repair deletions
  --verbose          Show commands as they run
  --json             Write a JSON result to stdout
  --help, -h         Show usage`;

export function parseCliArgs(argv: string[]): CliArgs {
  function parse() {
    try {
      return parseArgs({
        args: argv,
        allowPositionals: true,
        options: {
          platform: { type: "string" },
          profile: { type: "string", default: "production" },
          config: { type: "string" },
          "dry-run": { type: "boolean", default: false },
          verbose: { type: "boolean", default: false },
          json: { type: "boolean", default: false },
          yes: { type: "boolean", default: false },
          force: { type: "boolean", default: false },
          "skip-wait": { type: "boolean", default: false },
          repair: { type: "boolean", default: false },
          track: { type: "string" },
          name: { type: "string" },
          udid: { type: "string" },
          "via-url": { type: "boolean", default: false },
          "public-url": { type: "string" },
          listen: { type: "string" },
          path: { type: "string" },
          set: { type: "string" },
          build: { type: "string" },
          help: { type: "boolean", short: "h" },
          channel: { type: "string" },
          rollout: { type: "string" },
          server: { type: "string" },
          "key-id": { type: "string" },
          entry: { type: "string" },
          fingerprint: { type: "string" },
          descriptor: { type: "string" },
          bytecode: { type: "string" },
          rollback: { type: "string" },
          "expires-in": { type: "string" },
          message: { type: "string" },
          changelog: { type: "string" },
          "changelog-from-git": { type: "boolean" },
          critical: { type: "boolean" },
        },
      });
    } catch (error) {
      throw new ShipError("USAGE", `${errorMessage(error)}. See nitro-ship --help.`);
    }
  }

  const { positionals, values } = parse();
  const [name, action] = positionals;
  const command =
    values.help || !name || name === "help" ? "help" : commands.find((entry) => entry === name);
  // `devices add --help` asks for help; only the command decides how many positionals are allowed.
  const maxPositionals = command === "devices" || (command === "help" && name === "devices") ? 2 : 1;
  if (!command || positionals.length > maxPositionals) {
    throw new ShipError("USAGE", "Pass one nitro-ship command. See nitro-ship --help.");
  }
  const options: CliArgs = {
    command,
    profileName: values.profile,
    dryRun: values["dry-run"],
    verbose: values.verbose,
    json: values.json,
    yes: values.yes,
    force: values.force,
    skipWait: values["skip-wait"],
    repair: values.repair,
    viaUrl: values["via-url"],
    artifactPath: values.path,
    version: values.set,
    buildNumber: values.build,
  };
  if (command === "help") return options;
  options.configPath = optionalText(values.config, "--config");
  if (!profileNamePattern.test(options.profileName)) {
    throw new ShipError(
      "USAGE",
      "Pass a profile name with letters, digits, underscores, or hyphens.",
    );
  }

  const platform = values.platform;
  if (
    platform !== undefined &&
    platform !== "ios" &&
    platform !== "android" &&
    !(platform === "all" && (command === "release" || command === "update"))
  ) {
    throw new ShipError(
      "USAGE",
      command === "release" || command === "update"
        ? "Pass --platform ios, android, or all."
        : "Pass --platform ios or android.",
    );
  }
  if (command !== "devices" && deviceFlagsPresent(values)) {
    throw new ShipError("USAGE", "--name, --udid, --via-url, --listen and --public-url are available for devices.");
  }
  if (values.repair && (command !== "credentials" || platform !== "ios")) {
    throw new ShipError("USAGE", "--repair is available for credentials --platform ios.");
  }
  if (["credentials", "build", "submit", "release", "update"].includes(command) && !platform) {
    throw new ShipError("USAGE", `${command} requires --platform. See nitro-ship --help.`);
  }
  if (platform && (command === "init" || command === "version")) {
    throw new ShipError(
      "USAGE",
      "--platform is available for doctor, credentials, build, submit, release, and update.",
    );
  }
  if (values.force && command !== "init")
    throw new ShipError("USAGE", "--force is available for init.");
  if (options.skipWait && command !== "submit" && command !== "release") {
    throw new ShipError("USAGE", "--skip-wait is available for submit and release.");
  }
  if (values.path !== undefined && (command !== "submit" || !values.path.trim())) {
    throw new ShipError("USAGE", "Pass a non-empty artifact path with submit --path.");
  }
  if ((values.set !== undefined || values.build !== undefined) && command !== "version") {
    throw new ShipError("USAGE", "--set and --build are available for version.");
  }
  if (
    options.configPath &&
    (command === "init" ||
      (command === "credentials" && platform === "android") ||
      (command === "version" && (values.set !== undefined || values.build !== undefined)))
  ) {
    throw new ShipError(
      "USAGE",
      "--config is unavailable for init, Android credentials, and version with --set or --build.",
    );
  }
  const updateOptions = updateFlags(values);
  const submits = command === "submit" || command === "release";
  if (command !== "update" && updateOptions.present) {
    throw new ShipError("USAGE", "Update flags are available for update.");
  }
  if (!submits && command !== "update" && updateOptions.rollout !== undefined) {
    throw new ShipError("USAGE", "--rollout is available for submit, release and update.");
  }
  const track = optionalText(values.track, "--track");
  if (track !== undefined) {
    if (!submits) throw new ShipError("USAGE", "--track is available for submit and release.");
    if (!isPlayTrack(track)) {
      throw new ShipError("USAGE", "Pass --track internal, alpha, beta, or production.");
    }
  }
  if (command === "devices") return { ...options, ...deviceFlags(values, action, platform) };
  if (submits && (track !== undefined || updateOptions.rollout !== undefined)) {
    if (platform === "ios") {
      throw new ShipError("USAGE", "--track and --rollout apply to Android submissions.");
    }
    if (updateOptions.rollout === 0) {
      throw new ShipError("USAGE", "Pass --rollout from 1 to 100 for a Play submission.");
    }
    if (
      track !== undefined &&
      updateOptions.rollout !== undefined &&
      !stagedRolloutTracks.includes(track)
    ) {
      throw new ShipError(
        "USAGE",
        `The ${track} track has no staged rollout. Use --track beta or production with --rollout.`,
      );
    }
    return { ...options, platform, track, rollout: updateOptions.rollout };
  }
  if (command === "update") {
    if (!updateOptions.channel || !channelPattern.test(updateOptions.channel)) {
      throw new ShipError("USAGE", "Pass --channel with letters, digits, underscores, or hyphens.");
    }
    if (updateOptions.rollout === undefined) {
      throw new ShipError("USAGE", "Pass --rollout as an integer from 0 to 100.");
    }
  }
  return { ...options, platform, ...updateOptions.fields };
}

const channelPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const udidPattern = /^(?:[0-9A-Fa-f]{40}|[0-9A-Fa-f]{8}-[0-9A-Fa-f]{16})$/;
const playTracks: readonly PlayTrack[] = ["internal", "alpha", "beta", "production"];

function isPlayTrack(value: string): value is PlayTrack {
  return (playTracks as readonly string[]).includes(value);
}

function deviceFlagsPresent(values: Record<string, string | boolean | undefined>): boolean {
  return (
    values.name !== undefined ||
    values.udid !== undefined ||
    values["via-url"] === true ||
    values["public-url"] !== undefined ||
    values.listen !== undefined
  );
}

function deviceFlags(
  values: Record<string, string | boolean | undefined>,
  action: string | undefined,
  platform: string | undefined,
): Pick<CliArgs, "platform" | "devicesAction" | "deviceName" | "udid" | "publicUrl" | "listen"> {
  if (platform !== undefined && platform !== "ios") {
    throw new ShipError(
      "USAGE",
      "devices manages iOS ad hoc devices. Android internal builds install without registration.",
    );
  }
  if (action !== undefined && action !== "list" && action !== "add") {
    throw new ShipError("USAGE", "Pass devices list or devices add.");
  }
  const devicesAction = action ?? "list";
  const deviceName = optionalText(values.name, "--name");
  const udid = optionalText(values.udid, "--udid");
  const publicUrl = optionalText(values["public-url"], "--public-url");
  const listen = optionalText(values.listen, "--listen");
  const viaUrl = values["via-url"] === true;
  if (devicesAction === "list") {
    if (deviceFlagsPresent(values)) {
      throw new ShipError("USAGE", "Device options are available for devices add.");
    }
  } else if (viaUrl) {
    if (deviceName !== undefined || udid !== undefined) {
      throw new ShipError("USAGE", "Pass either --via-url or --name with --udid.");
    }
    if (publicUrl !== undefined && !/^https:\/\/[^\s/]+(?:\/\S*)?$/.test(publicUrl)) {
      throw new ShipError("USAGE", "Pass --public-url as an https URL.");
    }
    if (listen !== undefined && !/^[\w.:[\]-]+:\d{1,5}$/.test(listen)) {
      throw new ShipError("USAGE", "Pass --listen as host:port, for example 192.0.2.20:8080.");
    }
  } else {
    if (publicUrl !== undefined || listen !== undefined) {
      throw new ShipError("USAGE", "--public-url and --listen require --via-url.");
    }
    if (!deviceName || !udid) {
      throw new ShipError("USAGE", "Pass devices add --name <name> --udid <udid>, or --via-url.");
    }
    if (!udidPattern.test(udid)) {
      throw new ShipError("USAGE", "Pass --udid as a 40-character or 8-16 hex iOS device UDID.");
    }
  }
  return { platform: "ios", devicesAction, deviceName, udid, publicUrl, listen };
}
const keyIdPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const hex64 = /^[0-9a-f]{64}$/;
const uuidV7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function updateFlags(values: Record<string, string | boolean | undefined>): {
  present: boolean;
  channel?: string;
  rollout?: number;
  fields: Pick<
    CliArgs,
    | "channel"
    | "rollout"
    | "server"
    | "keyId"
    | "entry"
    | "fingerprint"
    | "descriptor"
    | "bytecode"
    | "rollback"
    | "expiresIn"
    | "message"
    | "changelog"
    | "changelogFromGit"
    | "critical"
  >;
} {
  const channel = optionalText(values.channel, "--channel");
  const rolloutText = optionalText(values.rollout, "--rollout");
  const server = optionalText(values.server, "--server");
  const keyId = optionalText(values["key-id"], "--key-id");
  const entry = optionalText(values.entry, "--entry");
  const fingerprint = optionalText(values.fingerprint, "--fingerprint");
  const descriptor = optionalText(values.descriptor, "--descriptor");
  const bytecode = optionalText(values.bytecode, "--bytecode");
  const rollback = optionalText(values.rollback, "--rollback");
  const expiresText = optionalText(values["expires-in"], "--expires-in");
  const message = optionalText(values.message, "--message");
  const changelog = optionalText(values.changelog, "--changelog");
  const changelogFromGit = values["changelog-from-git"] === true ? true : undefined;
  const critical = values.critical === true ? true : undefined;
  const present = [
    message,
    changelog,
    changelogFromGit,
    critical,
    channel,
    server,
    keyId,
    entry,
    fingerprint,
    descriptor,
    bytecode,
    rollback,
    expiresText,
  ].some((value) => value !== undefined);
  if (keyId && !keyIdPattern.test(keyId)) throw new ShipError("USAGE", "Pass a key id made of letters, digits, dots, underscores, or hyphens.");
  if (entry) assertRelative(entry, "--entry");
  if (fingerprint && !hex64.test(fingerprint)) {
    throw new ShipError("USAGE", "Pass --fingerprint as 64 hex characters.");
  }
  if (rollback && rollback !== "embedded" && !uuidV7.test(rollback)) {
    throw new ShipError("USAGE", "Pass --rollback embedded or an update id.");
  }
  const rollout = rolloutText === undefined ? undefined : boundedInteger(rolloutText, "--rollout", 0, 100);
  const expiresIn = expiresText === undefined ? undefined : boundedInteger(expiresText, "--expires-in", 1, 3650);
  return {
    present,
    channel,
    rollout,
    fields: { channel, rollout, server, keyId, entry, fingerprint, descriptor, bytecode, rollback, expiresIn, message, changelog, changelogFromGit, critical },
  };
}

function optionalText(value: string | boolean | undefined, flag: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !value.trim()) throw new ShipError("USAGE", `Pass a value for ${flag}.`);
  return value.trim();
}

function boundedInteger(value: string, flag: string, min: number, max: number): number {
  if (!/^\d+$/.test(value)) throw new ShipError("USAGE", `${flag} must be an integer from ${min} to ${max}.`);
  const parsed = Number(value);
  if (parsed < min || parsed > max) {
    throw new ShipError("USAGE", `${flag} must be an integer from ${min} to ${max}.`);
  }
  return parsed;
}

function assertRelative(value: string, flag: string): void {
  if (value.startsWith("/") || /^[A-Za-z]:/.test(value) || value.split(/[/\\]/).includes("..")) {
    throw new ShipError("USAGE", `${flag} must be a relative path inside the app.`);
  }
}
