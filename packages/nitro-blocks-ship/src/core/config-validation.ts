import { ShipError } from "./errors.ts";
import { defaultPlayTrack, stagedRolloutTracks } from "./play-release.ts";
import type { PlayTrack } from "./types.ts";

type Validator = (value: unknown, path: string) => void;
type Fields = Record<string, Validator>;

function invalid(path: string, expected: string): never {
  throw new ShipError("CONFIG", `${path}: ${expected}.`);
}

function asObject(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    invalid(path, "expected an object");
  }
  return value as Record<string, unknown>;
}

function object(required: Fields, optional: Fields = {}): Validator {
  return (value, path) => {
    const data = asObject(value, path);
    for (const [key, field] of Object.entries(required)) {
      field(data[key], `${path}.${key}`);
    }
    for (const key of Object.keys(data)) {
      if (Object.hasOwn(required, key)) continue;
      if (!Object.hasOwn(optional, key)) invalid(`${path}.${key}`, "unknown field");
      optional[key](data[key], `${path}.${key}`);
    }
  };
}

function string(value: unknown, path: string): asserts value is string {
  if (typeof value !== "string" || !value.trim() || /[\0\r\n]/.test(value)) {
    invalid(path, "expected a non-empty, single-line string");
  }
}

function pattern(expression: RegExp, expected: string): Validator {
  return (value, path) => {
    string(value, path);
    if (!expression.test(value)) invalid(path, expected);
  };
}

function oneOf(...choices: string[]): Validator {
  return (value, path) => {
    if (typeof value !== "string" || !choices.includes(value)) {
      invalid(path, `expected one of ${choices.join(", ")}`);
    }
  };
}

function strings(value: unknown, path: string): void {
  if (!Array.isArray(value)) invalid(path, "expected an array");
  value.forEach((entry: unknown, index) => string(entry, `${path}[${index}]`));
}

const envName = /^[A-Za-z_][A-Za-z0-9_]*$/;
const projectPath = pattern(
  /^(?![/\\]|[A-Za-z]:)(?!.*(?:^|[/\\])\.\.(?:[/\\]|$)).+$/,
  "expected a relative path inside the app",
);
const bundleIdentifier = pattern(
  /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/,
  "expected an iOS bundle identifier",
);
const applicationId = pattern(
  /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/,
  "expected an Android application ID",
);
const keychain = object({ service: string, account: string });

const secretTypes: Fields = {
  keychain,
  op: pattern(/^op:\/\/.+/, "expected an op:// secret reference"),
  env: pattern(envName, "expected an environment variable name"),
  file: string,
};

function secret(value: unknown, path: string): void {
  const keys = Object.keys(asObject(value, path));
  if (keys.length !== 1 || !Object.hasOwn(secretTypes, keys[0])) {
    invalid(path, "provide exactly one of keychain, op, env, or file");
  }
  object({ [keys[0]]: secretTypes[keys[0]] })(value, path);
}

const iosRequired: Fields = {
  project: (value, path) => {
    projectPath(value, path);
    if (typeof value === "string" && !/\.xc(?:odeproj|workspace)$/.test(value)) {
      invalid(path, "expected a .xcodeproj or .xcworkspace path");
    }
  },
  scheme: string,
  bundleIdentifier,
};

const iosOptional: Fields = {
  teamId: string,
  configuration: string,
  appStoreConnect: object(
    {},
    {
      appId: pattern(/^\d+$/, "expected a numeric App Store Connect app ID"),
      apiKey: object({ keyId: string, privateKey: secret }, { issuerId: string }),
      testflightGroups: strings,
    },
  ),
};

const playFields = object(
  { serviceAccount: secret },
  {
    track: oneOf("internal", "alpha", "beta", "production"),
    releaseStatus: oneOf("draft", "completed"),
    rollout: (value, path) => {
      if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 100) {
        invalid(path, "expected an integer percentage from 1 to 100");
      }
    },
    changesNotSentForReview: (value, path) => {
      if (typeof value !== "boolean") invalid(path, "expected a boolean");
    },
  },
);

const androidRequired = { projectDir: projectPath, applicationId };
const androidOptional: Fields = {
  module: pattern(/^[\w-]+(?::[\w-]+)*$/, "expected a Gradle module such as app"),
  keystore: object({ path: secret, storePassword: secret, keyAlias: string, keyPassword: secret }),
  play: (value, path) => {
    playFields(value, path);
    const play = value as { track?: PlayTrack; releaseStatus?: string; rollout?: number };
    if (play.rollout === undefined) return;
    if (play.releaseStatus !== undefined) {
      invalid(`${path}.rollout`, "remove releaseStatus; a rollout sets the release status itself");
    }
    if (!stagedRolloutTracks.includes(play.track ?? defaultPlayTrack)) {
      invalid(`${path}.rollout`, "a staged rollout needs track beta or production");
    }
  },
};

export const iosConfig = object(iosRequired, iosOptional);
export const androidConfig = object(androidRequired, androidOptional);
export const profileNamePattern = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

const profile = object(
  { distribution: oneOf("store", "internal", "simulator") },
  {
    autoIncrement: (value, path) => {
      if (typeof value !== "boolean") invalid(path, "expected a boolean");
    },
    env: (value, path) => {
      for (const [key, entry] of Object.entries(asObject(value, path))) {
        const field = `${path}[${JSON.stringify(key)}]`;
        if (!envName.test(key)) invalid(field, "expected an environment variable name");
        if (typeof entry !== "string" || entry.includes("\0")) invalid(field, "expected a string");
      }
    },
    ios: object({}, { ...iosRequired, ...iosOptional }),
    android: object({}, { ...androidRequired, ...androidOptional }),
  },
);

function serverOrigin(value: unknown, path: string): void {
  string(value, path);
  if (typeof value !== "string") return;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    invalid(path, "expected an absolute http(s) origin");
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== "/" && url.pathname !== "")
  ) {
    invalid(path, "expected an origin without a path, query, or credentials");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol === "https:") return;
  if (url.protocol === "http:" && local) return;
  invalid(path, "expected https, or http on localhost");
}

const otaConfig = object(
  {},
  {
    server: serverOrigin,
    keyId: pattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/, "expected a key id"),
    entry: projectPath,
    expiresInDays: (value, path) => {
      if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 3650) {
        invalid(path, "expected an integer from 1 to 3650");
      }
    },
  },
);

const cloudConfig = object(
  {
    url: serverOrigin,
  },
  {
    projectId: pattern(/^prj_[0-9a-z]{10,40}$/, "expected a Nitro Cloud project id (prj_…)"),
    token: secret,
    uploadArtifacts: (value, path) => {
      if (typeof value !== "boolean") invalid(path, "expected a boolean");
    },
  },
);

export const shipConfig = object(
  {
    app: object({ name: string, version: string }),
    profiles: (value, path) => {
      const entries = Object.entries(asObject(value, path));
      if (entries.length === 0) invalid(path, "define at least one profile");
      for (const [name, entry] of entries) {
        const field = `${path}[${JSON.stringify(name)}]`;
        if (!profileNamePattern.test(name))
          invalid(field, "use letters, digits, underscores, and hyphens");
        profile(entry, field);
      }
    },
  },
  {
    $schema: string,
    ios: iosConfig,
    android: androidConfig,
    ota: otaConfig,
    cloud: cloudConfig,
  },
);
