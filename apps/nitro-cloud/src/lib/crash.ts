import { frameFunctionName, type SymbolicatedFrame } from "nitro-blocks-cloud-contract";

/** Crash group route ids join the app and the fingerprint: `app_…-0123456789abcdef`. */
export function crashGroupParam(appId: string, groupId: string): string {
  return `${appId}-${groupId}`;
}

export function parseCrashGroupParam(value: string): { appId: string; groupId: string } | null {
  const match = /^(app_[0-9a-z]{10,40})-([0-9a-f]{16})$/.exec(value);
  return match ? { appId: match[1]!, groupId: match[2]! } : null;
}

const kindLabels: Record<string, string> = {
  native_crash: "Native crash",
  js_fatal: "JS fatal",
  js_error: "JS error",
  anr: "ANR",
  hang: "Hang",
  cpu_exception: "CPU exception",
  disk_exception: "Disk writes",
  low_memory: "Low memory",
};

export function crashKindLabel(kind: string): string {
  return kindLabels[kind] ?? kind;
}

/** What a frame says before and after symbolication, for the stack view. */
export function describeFrame(frame: SymbolicatedFrame): { name: string; location: string; raw: string | null } {
  const raw = rawFrame(frame);
  if (frame.source) {
    return {
      name: frameFunctionName(frame),
      location: `${frame.source.file}:${frame.source.line}:${frame.source.column + 1}`,
      raw,
    };
  }
  switch (frame.type) {
    case "js":
      return { name: frame.function ?? "anonymous", location: raw ?? "native", raw: null };
    case "jvm":
      return {
        name: frame.symbol ?? frame.function ?? "?",
        location: frame.file ? `${frame.file}${frame.line !== undefined ? `:${frame.line}` : ""}` : "Unknown source",
        raw: null,
      };
    case "native":
      return {
        name: frame.symbol ?? frame.function ?? `0x${(frame.offset ?? 0).toString(16)}`,
        location: `${frame.image ?? "?"} + ${frame.offset ?? 0}`,
        raw: null,
      };
  }
}

function rawFrame(frame: SymbolicatedFrame): string | null {
  if (frame.type !== "js" || frame.line === undefined || frame.column === undefined) return null;
  return `${frame.file ?? "?"}:${frame.line}:${frame.column}`;
}

/** In-app frames are what a team can fix: flagged by the device, or resolved outside node_modules. */
export function isInAppFrame(frame: SymbolicatedFrame): boolean {
  if (frame.inApp !== undefined) return frame.inApp;
  return frame.source !== undefined && !frame.source.file.includes("node_modules/");
}
