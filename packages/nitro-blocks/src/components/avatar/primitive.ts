import {
  actionDetails,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ChangeStatus,
} from "../../core";
import { darkColors, lightColors, type Scheme } from "../../theme/tokens";

export type AvatarVariant = "circle" | "rounded";
export type AvatarSize = "sm" | "md" | "lg" | "xl" | "32" | "40" | "64" | "96";
export type AvatarSizeInput = 32 | 40 | 64 | 96 | AvatarSize;
export type AvatarImageStatus = "idle" | "loading" | "loaded" | "error";

export type AvatarState = {
  readonly status: AvatarImageStatus;
  readonly hasImage: boolean;
  readonly initials: string;
  readonly decorative: boolean;
};

export interface AvatarActions {
  setStatus(status: AvatarImageStatus, source?: ActionSource): ChangeStatus;
  reset(source?: ActionSource): ChangeStatus;
  getState(): AvatarState;
}

export interface AvatarStatusTransitionOptions {
  current: AvatarImageStatus;
  next: AvatarImageStatus;
  controlled: boolean;
  source: ActionSource;
  onStatusChange?: (status: AvatarImageStatus, details: ActionDetails) => void;
  commit(status: AvatarImageStatus): void;
}

export function transitionAvatarStatus({
  current,
  next,
  controlled,
  source,
  onStatusChange,
  commit,
}: AvatarStatusTransitionOptions): ChangeStatus {
  if (Object.is(current, next)) return "accepted";
  const details = actionDetails(source);
  onStatusChange?.(next, details);
  if (details.defaultPrevented) return "refused";
  if (controlled) return "requested";
  commit(next);
  return "accepted";
}

export function avatarAgentIdentity(agentId?: string, sourceKey?: string): string | undefined {
  if (agentId !== undefined && sourceKey !== undefined) return `${agentId}:${sourceKey}`;
  return sourceKey ?? agentId;
}

export const avatarPrimitive = definePrimitive<AvatarState, AvatarActions>()({
  parts: ["root", "image", "fallback"],
});

const avatarPixelScale: Record<AvatarSize, number> = {
  sm: 32,
  md: 40,
  lg: 64,
  xl: 96,
  "32": 32,
  "40": 40,
  "64": 64,
  "96": 96,
};

export function normalizeAvatarSize(size: AvatarSizeInput = 40): AvatarSize {
  return String(size) as AvatarSize;
}

export function avatarPixels(size: AvatarSize): number {
  return avatarPixelScale[size];
}

/** Keep a face mounted across reorders by using the child's key when it has one. */
export function avatarGroupItemKey(key: string | null | undefined, index: number): string {
  if (key == null || key.length === 0) return `index:${index}`;
  return key;
}

/** How many faces to show, and how many collapse into the overflow count. */
export function avatarGroupLayout(total: number, max: number): { visible: number; overflow: number } {
  const count = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  const cap = Number.isFinite(max) ? Math.max(1, Math.floor(max)) : 1;
  if (count <= cap) return { visible: count, overflow: 0 };
  const visible = cap - 1;
  return { visible, overflow: count - visible };
}

/** First letter of the first and last word, or the first two letters of a single word. */
export function initialsFor(name?: string): string {
  const trimmed = name?.trim();
  if (!trimmed) return "";
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  const first = words[0]![0] ?? "";
  const last = words[words.length - 1]![0] ?? "";
  return (first + last).toUpperCase();
}

function hashName(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return hash;
}

const lightSwatches = [
  { bg: lightColors.accentSoft, fg: lightColors.accentSoftForeground },
  { bg: lightColors.successSoft, fg: lightColors.successSoftForeground },
  { bg: lightColors.warningSoft, fg: lightColors.warningSoftForeground },
  { bg: lightColors.dangerSoft, fg: lightColors.dangerSoftForeground },
] as const;

const darkSwatches = [
  { bg: darkColors.accentSoft, fg: darkColors.accentSoftForeground },
  { bg: darkColors.successSoft, fg: darkColors.successSoftForeground },
  { bg: darkColors.warningSoft, fg: darkColors.warningSoftForeground },
  { bg: darkColors.dangerSoft, fg: darkColors.dangerSoftForeground },
] as const;

export function avatarSwatchFor(name: string, scheme: Scheme): { bg: string; fg: string } {
  const palette = scheme === "dark" ? darkSwatches : lightSwatches;
  return palette[hashName(name.trim()) % palette.length]!;
}

export function resolveAvatarInitialStatus(
  hasImage: boolean,
  isAsyncLoader: boolean,
): AvatarImageStatus {
  if (!hasImage) return "idle";
  return isAsyncLoader ? "loading" : "loaded";
}

export function shouldShowAvatarImage(hasImage: boolean, status: AvatarImageStatus): boolean {
  return hasImage && status !== "error";
}

export function shouldShowAvatarFallback(hasImage: boolean, status: AvatarImageStatus): boolean {
  return !hasImage || status === "idle" || status === "loading" || status === "error";
}
