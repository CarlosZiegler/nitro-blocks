import { z } from "zod";
import { sha256, uuidV7 } from "./ids.ts";

/**
 * Crash reports carried by the `crash` device event (envelope schema 2).
 *
 * Sources, all without signal handlers so that another crash SDK keeps working:
 * - iOS: MetricKit diagnostics (crash, hang, CPU and disk-write exceptions), delivered on a later launch.
 * - Android: `ApplicationExitInfo` (API 30+: crash, native crash tombstone, ANR, low-memory kill), read
 *   on a later launch, plus a chained uncaught-exception hook for the JVM stack of a crash.
 * - JavaScript: launch failures, React render failures, timers and `captureError`.
 *
 * Privacy: frames carry binary or file base names, never device paths. Messages are scrubbed on the
 * device and again by the Cloud, and capped at `crashLimits.maxMessageLength`.
 */
export const crashKind = z.enum([
  "native_crash",
  "js_fatal",
  "js_error",
  "anr",
  "hang",
  "cpu_exception",
  "disk_exception",
  "low_memory",
]);
export type CrashKind = z.infer<typeof crashKind>;

/** Kinds that end the process. They decide crash-free sessions and users. */
export const fatalCrashKinds: readonly CrashKind[] = ["native_crash", "js_fatal", "anr"];

export function isFatalCrash(kind: CrashKind): boolean {
  return fatalCrashKinds.includes(kind);
}

export const crashLimits = {
  maxFrames: 64,
  maxMessageLength: 300,
} as const;

const token = (max: number) => z.string().min(1).max(max).regex(/^[^\0\r\n]*$/, "expected a single line");

/** Hardware model identifier: `iPhone16,2`, `iPad14,5`, `Pixel 7a`, `SM-S918B`. */
export const deviceModelPattern = /^[A-Za-z0-9][A-Za-z0-9 ,._()+-]{0,63}$/;
export const deviceModel = z.string().regex(deviceModelPattern, "expected a hardware model identifier");

/**
 * One stack frame, innermost first.
 *
 * - `js`: a Hermes frame. Release bytecode has no debug info, so `line` is 1 and `column` is the
 *   bytecode offset that the bundle's source map resolves.
 * - `native`: a machine frame. `image` is the binary base name and `offset` the offset into it.
 * - `jvm`: a Java or Kotlin frame. `symbol` is `class.method`, `file` and `line` come from the class.
 */
export const crashFrame = z.object({
  type: z.enum(["js", "native", "jvm"]),
  function: token(200).optional(),
  file: token(200).optional(),
  line: z.int().min(0).max(100_000_000).optional(),
  column: z.int().min(0).max(1_000_000_000).optional(),
  image: token(200).optional(),
  offset: z.int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  symbol: token(300).optional(),
  /** Set by the device when it knows the frame belongs to the app (its executable, its package). */
  inApp: z.boolean().optional(),
});
export type CrashFrame = z.infer<typeof crashFrame>;

export const crashReport = z.object({
  kind: crashKind,
  /** `TypeError`, `EXC_BAD_ACCESS`, `java.lang.IllegalStateException`, `SIGSEGV`, `ANR`. */
  exception: z
    .object({
      type: token(160),
      code: token(60).optional(),
      signal: token(20).optional(),
    })
    .optional(),
  message: z.string().max(crashLimits.maxMessageLength).optional(),
  frames: z.array(crashFrame).max(crashLimits.maxFrames).default([]),
  /** The code that crashed. It can differ from the reporting process after an OTA update or a rollback. */
  bundle: z
    .object({
      source: z.enum(["embedded", "ota", "unknown"]),
      updateId: uuidV7.optional(),
      sha256: sha256.optional(),
    })
    .default({ source: "unknown" }),
  /** The store build that crashed, when it differs from the envelope's (an app update in between). */
  appVersion: z.string().regex(/^[0-9A-Za-z.+-]{1,40}$/).optional(),
  buildNumber: z.string().regex(/^[0-9A-Za-z.+-]{1,40}$/).optional(),
  osVersion: z.string().regex(/^\d{1,3}(\.\d{1,3})?$/).optional(),
  /** False when the crashed session could not be identified; `sessionId` is then the reporter's. */
  attributed: z.boolean().default(true),
});
export type CrashReport = z.infer<typeof crashReport>;

const messagePatterns: [RegExp, string][] = [
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]"],
  [/(https?:\/\/[^\s?#]+)\?[^\s#]*/g, "$1?[query]"],
  [/\b(Bearer|token|password|secret|apikey|api_key)(\s*[:=]\s*|\s+)\S+/gi, "$1$2[redacted]"],
  [/\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g, "[id]"],
  [/\/(Users|home|var\/mobile|data\/user\/\d+)\/[^\s/]+/g, "/$1/~"],
  [/\d{5,}/g, "[n]"],
];

/**
 * Scrubs an error message before it is stored: e-mails, query strings, secrets, UUIDs, home
 * directories and runs of five or more digits (phone, card and account numbers). The device applies
 * the same rules; the Cloud applies them again.
 */
export function scrubCrashMessage(value: string): string {
  let result = value.replace(/[\0\r\n\t]+/g, " ");
  for (const [pattern, replacement] of messagePatterns) result = result.replace(pattern, replacement);
  result = result.trim();
  return result.length > crashLimits.maxMessageLength ? `${result.slice(0, crashLimits.maxMessageLength - 1)}…` : result;
}

/** A frame after symbolication: `source` is the original position from the bundle's source map. */
export interface SymbolicatedFrame extends CrashFrame {
  source?: { file: string; line: number; column: number; name?: string };
}

/**
 * The function a frame runs in. Release bundles are not minified, so Hermes reports the original
 * function name; the source map's `name` is only the identifier at the mapped position (often a
 * callee), so it is the fallback for anonymous functions.
 */
export function frameFunctionName(frame: SymbolicatedFrame): string {
  if (frame.function && frame.function !== "anonymous") return frame.function;
  return frame.source?.name ?? frame.function ?? "anonymous";
}

/** The label a frame contributes to a crash group: stable across builds (no line numbers or offsets for JS). */
export function frameSignature(frame: SymbolicatedFrame): string | undefined {
  if (frame.source) return `${frameFunctionName(frame)}@${frame.source.file}`;
  switch (frame.type) {
    case "js":
      return frame.function && frame.function !== "anonymous" ? `js:${frame.function}` : undefined;
    case "jvm":
      return frame.symbol ?? frame.function;
    case "native":
      if (!frame.image) return undefined;
      return frame.symbol ? `${frame.image}!${frame.symbol}` : `${frame.image}+${frame.offset ?? 0}`;
  }
}

/** The frames that decide a group: in-app frames first, three of them. */
export function groupingFrames(frames: SymbolicatedFrame[]): SymbolicatedFrame[] {
  const usable = frames.filter((frame) => frameSignature(frame) !== undefined);
  const inApp = usable.filter((frame) => frame.inApp === true || (frame.source && !frame.source.file.includes("node_modules/")));
  return (inApp.length > 0 ? inApp : usable).slice(0, 3);
}

/** Group class: JS errors and native crashes never share a group, fatal or not. */
function kindClass(kind: CrashKind): string {
  if (kind === "js_fatal" || kind === "js_error") return "js";
  return kind;
}

/** The text hashed into a crash group id. */
export function groupingKey(kind: CrashKind, exceptionType: string | undefined, frames: SymbolicatedFrame[]): string {
  const signatures = groupingFrames(frames).map((frame) => frameSignature(frame));
  return [kindClass(kind), exceptionType ?? "", ...signatures].join("\n");
}

/**
 * Parses a Hermes `Error.stack`. Frames look like `at name (address at main.hbc:1:772060)`,
 * `at name (main.js:12:3)` or `at name (native)`. Paths are cut to their base name.
 */
export function parseHermesStack(stack: string): CrashFrame[] {
  const frames: CrashFrame[] = [];
  for (const raw of stack.split("\n")) {
    if (frames.length >= crashLimits.maxFrames) break;
    const line = raw.trim();
    const located = /^at (?:(.+?) )?\((?:address at )?(.+):(\d+):(\d+)\)$/.exec(line) ?? /^at ()(.+):(\d+):(\d+)$/.exec(line);
    if (located) {
      const file = located[2]!.replace(/^.*[/\\]/, "").slice(0, 200);
      frames.push({
        type: "js",
        ...(located[1] ? { function: located[1].slice(0, 200) } : {}),
        ...(file ? { file } : {}),
        line: Number(located[3]),
        column: Number(located[4]),
      });
      continue;
    }
    const native = /^at (.+?) \(native\)$/.exec(line);
    if (native) frames.push({ type: "js", function: native[1]!.slice(0, 200) });
  }
  return frames;
}
