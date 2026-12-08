/**
 * Turns a measured view tree into skeleton bones.
 *
 * The native hosts walk the real UIKit and Android trees and apply these same
 * rules. Text becomes one pill per line, an image becomes its frame, and a
 * short button becomes a single block. Layout containers contribute nothing.
 */

export const TEXT_BAR_RATIO = 0.62;
export const MIN_BONE_SIDE = 2;
/** A control taller than this keeps the bones of its contents. */
export const CONTROL_MAX_EXTENT = 56;
export const MIN_TEXT_BAR = 4;
const CONTROL_RADIUS = 8;

export type BoneKind = "text" | "image" | "control" | "block";

export type MeasuredBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
};

export type MeasuredNode = {
  kind: "box" | "text" | "image" | "ignore";
  frame: MeasuredBox;
  /** Line boxes in the same space as `frame`. Omitted text uses the frame as one line. */
  lines?: readonly MeasuredBox[];
  /** The view paints a fill. */
  filled?: boolean;
  /** The view is a button or other short control. */
  button?: boolean;
  /** The view clips its descendants to `frame`. Scrollables and rounded fills set this. */
  clips?: boolean;
  children?: readonly MeasuredNode[];
};

export type Bone = MeasuredBox & { kind: BoneKind };

type Clip = { x: number; y: number; width: number; height: number };

function intersect(a: Clip, b: Clip): Clip | undefined {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= x || bottom <= y) return undefined;
  return { x, y, width: right - x, height: bottom - y };
}

function clipBone(bone: Bone, clip: Clip | undefined): Bone | undefined {
  if (!clip) return bone;
  const kept = intersect(clip, bone);
  if (!kept) return undefined;
  if (kept.width === bone.width && kept.height === bone.height && kept.x === bone.x && kept.y === bone.y) {
    return bone;
  }
  const cap = Math.min(kept.width, kept.height) / 2;
  return { ...bone, x: kept.x, y: kept.y, width: kept.width, height: kept.height, radius: Math.min(bone.radius, cap) };
}

function clampRadius(radius: number, width: number, height: number): number {
  const cap = Math.min(width, height) / 2;
  if (!Number.isFinite(radius) || radius <= 0) return 0;
  return Math.min(radius, cap);
}

/** A text line becomes a pill about the cap height, centered on the line box. */
export function shapeTextBar(line: MeasuredBox): Bone | undefined {
  if (line.width < MIN_BONE_SIDE || line.height < MIN_BONE_SIDE) return undefined;
  const height = Math.min(line.height, Math.max(MIN_TEXT_BAR, line.height * TEXT_BAR_RATIO));
  return {
    x: line.x,
    y: line.y + (line.height - height) / 2,
    width: line.width,
    height,
    radius: height / 2,
    kind: "text",
  };
}

function hasKind(nodes: readonly MeasuredNode[], kind: MeasuredNode["kind"]): boolean {
  for (const node of nodes) {
    if (node.kind === "ignore") continue;
    if (node.kind === kind) return true;
    if (node.children && hasKind(node.children, kind)) return true;
  }
  return false;
}

function controlRadius(frame: MeasuredBox): number {
  const cap = Math.min(frame.width, frame.height) / 2;
  const radius = frame.radius > 0 ? frame.radius : Math.min(CONTROL_RADIUS, cap);
  return Math.min(radius, cap);
}

function isShort(frame: MeasuredBox): boolean {
  return (
    frame.height <= CONTROL_MAX_EXTENT &&
    frame.height >= MIN_BONE_SIDE &&
    frame.width >= MIN_BONE_SIDE
  );
}

function block(frame: MeasuredBox, kind: BoneKind, radius: number): Bone | undefined {
  if (frame.width < MIN_BONE_SIDE || frame.height < MIN_BONE_SIDE) return undefined;
  return {
    x: frame.x,
    y: frame.y,
    width: frame.width,
    height: frame.height,
    radius,
    kind,
  };
}

function emit(bone: Bone | undefined, clip: Clip | undefined, into: Bone[]): void {
  if (!bone) return;
  const kept = clipBone(bone, clip);
  if (kept) into.push(kept);
}

function bonesOf(node: MeasuredNode, clip: Clip | undefined, into: Bone[]): void {
  if (node.kind === "ignore") return;
  if (node.kind === "text") {
    const lines = node.lines ?? [node.frame];
    for (const line of lines) emit(shapeTextBar(line), clip, into);
    return;
  }
  if (node.kind === "image") {
    emit(block(node.frame, "image", clampRadius(node.frame.radius, node.frame.width, node.frame.height)), clip, into);
    return;
  }

  const children = node.children ?? [];
  const button = node.button === true && isShort(node.frame);
  const filledControl =
    node.filled === true && isShort(node.frame) && hasKind(children, "text") && !hasKind(children, "image");
  if (button || filledControl) {
    emit(block(node.frame, "control", controlRadius(node.frame)), clip, into);
    return;
  }
  const innerClip = node.clips === true ? intersect(clip ?? node.frame, node.frame) : clip;
  if (children.length > 0) {
    for (const child of children) bonesOf(child, innerClip, into);
    return;
  }
  if (node.filled !== true) return;
  emit(block(node.frame, "block", clampRadius(node.frame.radius, node.frame.width, node.frame.height)), clip, into);
}

export function bonesFromTree(root: MeasuredNode): readonly Bone[] {
  const bones: Bone[] = [];
  bonesOf(root, undefined, bones);
  return bones;
}

/**
 * A stable string for the measured tree. The native hosts rebuild bones every draw while
 * loading; if the signature is unchanged the path is reused so the extra work is cheap.
 * This mirrors what both platforms compute, so a text update or a child moving without
 * the wrapper resizing produces a fresh signature.
 */
export function fingerprintTree(node: MeasuredNode): string {
  const bones = bonesFromTree(node);
  const parts: string[] = [];
  for (const bone of bones) {
    parts.push(
      `${Math.round(bone.x)},${Math.round(bone.y)},${Math.round(bone.width)},${Math.round(bone.height)},${Math.round(bone.radius)}`,
    );
  }
  return parts.join("|");
}
