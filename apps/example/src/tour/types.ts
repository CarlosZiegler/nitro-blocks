import type { AgentQuery } from "nitro-blocks/agent";

/**
 * One step of a scripted recording. Durations are in seconds. `caption` and `chapter` are not shown
 * in the app: post-production reads the same script and overlays them from that step until the next
 * captioned step.
 */
export type TourStep = { caption?: string; chapter?: string } & (
  | { type: "marker" }
  | { type: "type"; sample: string; seconds: number }
  | { type: "activate"; name: string; seconds: number }
  | { type: "expandSheet"; seconds: number }
  | { type: "wait"; seconds: number }
  | { type: "open"; slug: string; seconds?: number }
  | { type: "back"; seconds?: number }
  | { type: "tab"; name: "Components" | "Theme"; seconds?: number }
  | { type: "scroll"; by: number; seconds: number }
  | { type: "scrollTop"; seconds: number }
  | { type: "scheme"; value: "light" | "dark"; seconds?: number }
  | { type: "glass"; value: boolean; seconds?: number }
  /** Drive a control through the screen's agent registry, like an agent would. */
  | { type: "act"; query: AgentQuery; action: string; args?: unknown; seconds?: number }
);

export type TourScript = readonly TourStep[];

/** Seconds a step occupies on the timeline. */
export function stepDuration(step: TourStep): number {
  switch (step.type) {
    case "marker":
      return MARKER_SECONDS;
    case "type":
    case "activate":
    case "expandSheet":
    case "wait":
    case "scroll":
    case "scrollTop":
      return step.seconds;
    case "open":
    case "back":
    case "tab":
      return step.seconds ?? 1.2;
    case "scheme":
    case "glass":
      return step.seconds ?? 1.5;
    case "act":
      return step.seconds ?? 1.5;
  }
}

export const MARKER_SECONDS = 0.5;
