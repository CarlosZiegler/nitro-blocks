/**
 * The contract every part of nitro-ship codes against: the CLI core and the
 * iOS and Android providers all build on these shapes.
 */

export type Platform = "ios" | "android";

/** Where a secret lives. A value is never stored in `nitro-ship.json`. */
export type SecretRef =
  | { keychain: { service: string; account: string } } // macOS Keychain (`security`)
  | { op: string } // 1Password reference, `op://vault/item/field`
  | { env: string } // a process environment variable
  | { file: string }; // a file path, e.g. a .p8 or a service-account JSON outside the repo

export type PlayTrack = "internal" | "alpha" | "beta" | "production";

export interface IosConfig {
  /** Path to the .xcodeproj or .xcworkspace, relative to the app root. */
  project: string;
  scheme: string;
  bundleIdentifier: string;
  /** Apple Developer Team ID; falls back to the project's DEVELOPMENT_TEAM. */
  teamId?: string;
  /** Xcode configuration for store builds (default "Release"). */
  configuration?: string;
  appStoreConnect?: {
    /** Numeric App Store Connect app id; looked up by bundle id when absent. */
    appId?: string;
    /** App Store Connect API key used by `asc`: key id, issuer id (absent for individual keys) and the .p8. */
    apiKey?: { keyId: string; issuerId?: string; privateKey: SecretRef };
    /** External TestFlight groups a submitted build is added to. */
    testflightGroups?: string[];
  };
}

export interface AndroidConfig {
  /** The Gradle project directory, relative to the app root (contains gradlew). */
  projectDir: string;
  /** Gradle module that produces the app (default "app"). */
  module?: string;
  applicationId: string;
  keystore?: {
    path: SecretRef; // the .jks/.keystore file
    storePassword: SecretRef;
    keyAlias: string;
    keyPassword: SecretRef;
  };
  play?: {
    serviceAccount: SecretRef; // Google service-account JSON with Play Console access
    /** Default `internal`. Production needs a `store` profile and this set to `production`. */
    track?: PlayTrack;
    /** `draft` (default) waits in Play Console; `completed` releases to the whole track. */
    releaseStatus?: "draft" | "completed";
    /** Staged rollout percentage from 1 to 100 for beta or production. Below 100 the release is `inProgress`. Not combined with `releaseStatus`. */
    rollout?: number;
    /** Commit without sending the changes for review; send them later in Play Console. */
    changesNotSentForReview?: boolean;
  };
}

export interface Profile {
  /** `store`: signed for TestFlight / Play; `internal`: ad-hoc / internal sharing; `simulator`: local only. */
  distribution: "store" | "internal" | "simulator";
  /** Increment the build number from the store's latest build before building. Default true for `store`. */
  autoIncrement?: boolean;
  /** Extra environment for the JS bundle and native build (non-secret values only). */
  env?: Record<string, string>;
  ios?: Partial<IosConfig>;
  android?: Partial<AndroidConfig>;
}

/** Optional update server settings. The signing seed is never stored here. */
export interface OtaConfig {
  /** Update server origin, for example "https://ota.example.com". */
  server?: string;
  /** Signing key id. The private seed stays in the Keychain or a key file outside the repository. */
  keyId?: string;
  /** App entry relative to the app root. Defaults to app.json `entry` or src/index.tsx. */
  entry?: string;
  /** Days until a published manifest expires. Default 90. */
  expiresInDays?: number;
}

/** Optional Nitro Cloud reporting. Reports never fail a build when the Cloud is unreachable. */
export interface CloudConfig {
  /** Nitro Cloud origin, for example "https://cloud.example.com". */
  url: string;
  /** The project ID for reports and the default for management commands. */
  projectId?: string;
  /** API token. NITRO_CLOUD_TOKEN wins when set. Use a Keychain, 1Password, env or file reference. */
  token?: SecretRef;
  /** Upload the IPA/AAB to the Cloud's private artifact storage (up to 95 MB). Default false. */
  uploadArtifacts?: boolean;
}

/** `nitro-ship.json` next to the app (like eas.json). */
export interface ShipConfig {
  $schema?: string;
  app: {
    name: string;
    /** Marketing version, e.g. "1.0.0" (CFBundleShortVersionString / versionName). */
    version: string;
  };
  ios?: IosConfig;
  android?: AndroidConfig;
  /** Over-the-air JavaScript updates. Absent until you publish an update. */
  ota?: OtaConfig;
  /** Nitro Cloud reporting. Absent means no reporting. */
  cloud?: CloudConfig;
  profiles: Record<string, Profile>;
}

export interface RunOptions {
  cwd?: string;
  env?: Record<string, string>;
  /** Written to stdin; use this for secrets, never argv. */
  input?: string;
  /** Do not echo output live (still captured). */
  quiet?: boolean;
  /** Values to mask if they appear in echoed or returned output. */
  redact?: string[];
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Every external command goes through this, so tests use a fake and --dry-run prints the plan. */
export interface Runner {
  run(command: string, args: string[], options?: RunOptions): Promise<RunResult>;
}

export interface SecretStore {
  get(ref: SecretRef): Promise<string>;
  /** Only Keychain and file refs are writable. */
  set(ref: SecretRef, value: string): Promise<void>;
  has(ref: SecretRef): Promise<boolean>;
}

export interface Logger {
  step(message: string): void;
  info(message: string): void;
  warn(message: string): void;
  success(message: string): void;
  error(message: string): void;
}

export interface Context {
  /** Directory that holds nitro-ship.json (the app root). */
  root: string;
  config: ShipConfig;
  profileName: string;
  /** The profile merged over the top-level ios/android config. */
  profile: Profile;
  ios?: IosConfig;
  android?: AndroidConfig;
  runner: Runner;
  secrets: SecretStore;
  log: Logger;
  dryRun: boolean;
  /** Scratch directory for this run (archives, export options, keys written for a tool); removed at the end. */
  workDir: string;
}

export interface DoctorCheck {
  name: string;
  ok: boolean;
  message: string;
  /** The command or action that fixes it. */
  fix?: string;
}

export interface BuildResult {
  platform: Platform;
  /** .ipa or .aab path. */
  artifactPath: string;
  /** Android only: a universal APK signed with the upload key, for internal sharing. */
  apkPath?: string;
  version: string;
  buildNumber: string;
}

export interface SubmitResult {
  platform: Platform;
  message: string;
  /** App Store Connect / Play Console URL for the build, when known. */
  url?: string;
}

export interface SubmitOptions {
  /** Upload to App Store Connect without waiting for processing or assigning TestFlight groups. */
  skipWait?: boolean;
  /** Android only: overrides android.play.track. */
  track?: PlayTrack;
  /** Android only: staged rollout percentage from 1 to 100; overrides android.play.rollout. */
  rollout?: number;
}

export interface CredentialOptions {
  interactive: boolean;
  /** iOS: list stale provisioning profiles of the app; delete them only together with `yes`. */
  repair?: boolean;
  /** Confirms a destructive repair. */
  yes?: boolean;
}

/** `nitro-ship devices`: list registered ad hoc devices or register one. */
export interface DeviceRequest {
  action: "list" | "add";
  name?: string;
  udid?: string;
  /** Collect the UDID from a registration URL and QR code instead of --udid. */
  viaUrl?: boolean;
  /** host:port the registration server listens on. Default: this Mac's LAN address on port 8080. */
  listen?: string;
  /** Externally reachable https URL that forwards to the registration server. */
  publicUrl?: string;
}

export interface PlatformProvider {
  platform: Platform;
  doctor(ctx: Context): Promise<DoctorCheck[]>;
  /**
   * Interactive or flag-driven setup of signing and store access; stores secrets via ctx.secrets.
   * May return a report of the signing assets it checked.
   */
  credentials(ctx: Context, options: CredentialOptions): Promise<unknown>;
  /** Ad hoc device registration; only platforms that need it implement this. */
  devices?(ctx: Context, request: DeviceRequest): Promise<unknown>;
  /** The next build number: store latest + 1 when autoIncrement, else the project's current one. */
  nextBuildNumber(ctx: Context): Promise<string>;
  build(ctx: Context, options: { buildNumber: string }): Promise<BuildResult>;
  submit(ctx: Context, artifact: BuildResult, options?: SubmitOptions): Promise<SubmitResult>;
}
