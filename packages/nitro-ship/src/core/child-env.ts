/**
 * The one environment every child process gets. nitro-ship reads secrets itself and hands them to
 * tools only through 0600 files or stdin, so no child inherits a variable that holds one.
 *
 * Every spawn in nitro-ship passes `env: childEnv()`. main() calls `protectSecretEnv(config)` as
 * soon as nitro-ship.json is loaded, before it starts any process.
 */

/** Variables nitro-ship reads as credentials whatever the config says. */
export const reservedSecretEnv: readonly string[] = ["NITRO_OTA_ADMIN_TOKEN", "NITRO_CLOUD_TOKEN"];

let protectedNames = new Set(reservedSecretEnv);

/** Names of every `{ "env": NAME }` secret reference in the config, at any depth and in any profile. */
export function secretEnvNames(config: unknown): string[] {
  const names = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (value === null || typeof value !== "object") return;
    const entries = Object.entries(value);
    if (entries.length === 1 && entries[0][0] === "env" && typeof entries[0][1] === "string") {
      names.add(entries[0][1]);
      return;
    }
    for (const [, entry] of entries) visit(entry);
  };
  visit(config);
  return [...names];
}

/** Replaces the protected names with the reserved ones plus the config's secret references. */
export function protectSecretEnv(config?: unknown): void {
  protectedNames = new Set([...reservedSecretEnv, ...secretEnvNames(config)]);
}

/** True when no child process may receive this variable. */
export function isProtectedEnv(name: string): boolean {
  return protectedNames.has(name);
}

/** The parent environment without protected variables. Values may be filtered further by the caller. */
export function childEnv(
  keep: (value: string) => boolean = () => true,
  source: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(source).filter(
      ([name, value]) => !protectedNames.has(name) && (value === undefined || keep(value)),
    ),
  );
}
