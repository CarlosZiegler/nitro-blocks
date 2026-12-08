import { expect, test } from "bun:test";
import {
  bonesFromTree,
  fingerprintTree,
  shapeTextBar,
  type MeasuredNode,
} from "../src/components/skeleton/bones";

const box = (
  frame: MeasuredNode["frame"],
  extra: Partial<MeasuredNode> = {},
): MeasuredNode => ({ kind: "box", frame, ...extra });

test("a text line becomes a centered pill at 62% of the line height", () => {
  const bar = shapeTextBar({ x: 10, y: 20, width: 80, height: 10, radius: 0 });
  expect(bar).toEqual({ x: 10, y: 21.9, width: 80, height: 6.2, radius: 3.1, kind: "text" });
});

test("a hairline is not a bone", () => {
  expect(shapeTextBar({ x: 0, y: 0, width: 1, height: 12, radius: 0 })).toBeUndefined();
  expect(
    bonesFromTree(box({ x: 0, y: 0, width: 40, height: 1, radius: 0 }, { filled: true })),
  ).toEqual([]);
});

test("omitted text lines use the frame, and an empty list draws nothing", () => {
  const frame = { x: 0, y: 0, width: 100, height: 16, radius: 0 };
  expect(bonesFromTree({ kind: "text", frame }).map((bone) => bone.kind)).toEqual(["text"]);
  expect(bonesFromTree({ kind: "text", frame, lines: [] })).toEqual([]);
});

test("a card keeps the image and the text lines, not the card itself", () => {
  const card: MeasuredNode = box(
    { x: 0, y: 0, width: 200, height: 160, radius: 16 },
    {
      filled: true,
      children: [
        { kind: "image", frame: { x: 16, y: 16, width: 48, height: 48, radius: 24 } },
        {
          kind: "text",
          frame: { x: 76, y: 20, width: 100, height: 40, radius: 0 },
          lines: [
            { x: 76, y: 20, width: 90, height: 16, radius: 0 },
            { x: 76, y: 40, width: 60, height: 14, radius: 0 },
          ],
        },
      ],
    },
  );
  const bones = bonesFromTree(card);
  expect(bones.map((bone) => bone.kind)).toEqual(["image", "text", "text"]);
  expect(bones[0]).toMatchObject({ x: 16, y: 16, width: 48, height: 48, radius: 24 });
});

test("a short filled button collapses to one control, and an outline button does too", () => {
  const label: MeasuredNode = {
    kind: "text",
    frame: { x: 12, y: 12, width: 40, height: 16, radius: 0 },
  };
  const filled = box(
    { x: 0, y: 0, width: 80, height: 44, radius: 22 },
    { filled: true, children: [label] },
  );
  expect(bonesFromTree(filled)).toEqual([
    { x: 0, y: 0, width: 80, height: 44, radius: 22, kind: "control" },
  ]);
  const outline = box(
    { x: 0, y: 0, width: 80, height: 44, radius: 0 },
    { button: true, children: [label] },
  );
  expect(bonesFromTree(outline)).toEqual([
    { x: 0, y: 0, width: 80, height: 44, radius: 8, kind: "control" },
  ]);
});

test("a short filled view that also contains an image keeps both bones", () => {
  const row = box(
    { x: 0, y: 0, width: 200, height: 48, radius: 8 },
    {
      filled: true,
      children: [
        { kind: "image", frame: { x: 8, y: 8, width: 32, height: 32, radius: 0 } },
        { kind: "text", frame: { x: 48, y: 16, width: 80, height: 16, radius: 0 } },
      ],
    },
  );
  expect(bonesFromTree(row).map((bone) => bone.kind)).toEqual(["image", "text"]);
});

test("an ignored subtree and a tall layout container contribute nothing of their own", () => {
  const tree = box(
    { x: 0, y: 0, width: 200, height: 120, radius: 0 },
    {
      children: [
        { kind: "ignore", frame: { x: 0, y: 0, width: 80, height: 20, radius: 0 }, filled: true },
        box({ x: 0, y: 40, width: 40, height: 40, radius: 4 }, { filled: true }),
      ],
    },
  );
  expect(bonesFromTree(tree)).toEqual([
    { x: 0, y: 40, width: 40, height: 40, radius: 4, kind: "block" },
  ]);
});

test("a scrolled descendant stays inside the clipping ancestor's frame", () => {
  // A scroll container that has been scrolled 100 points: the row at y=-40 would leak above,
  // the row at y=240 would leak below, and only the middle row is fully visible. The walk
  // must clip to the scroll container's frame (0,0,200,160).
  const scroller = box(
    { x: 0, y: 0, width: 200, height: 160, radius: 0 },
    {
      clips: true,
      children: [
        { kind: "image", frame: { x: 0, y: -40, width: 200, height: 40, radius: 0 } },
        { kind: "image", frame: { x: 0, y: 40, width: 200, height: 40, radius: 0 } },
        { kind: "image", frame: { x: 0, y: 240, width: 200, height: 40, radius: 0 } },
      ],
    },
  );
  const bones = bonesFromTree(scroller);
  expect(bones).toEqual([{ x: 0, y: 40, width: 200, height: 40, radius: 0, kind: "image" }]);
});

test("a bone that straddles the clip edge is trimmed instead of dropped", () => {
  const scroller = box(
    { x: 0, y: 0, width: 200, height: 100, radius: 0 },
    {
      clips: true,
      children: [
        box(
          { x: 0, y: 60, width: 200, height: 80, radius: 12 },
          { filled: true },
        ),
      ],
    },
  );
  const bones = bonesFromTree(scroller);
  expect(bones).toEqual([{ x: 0, y: 60, width: 200, height: 40, radius: 12, kind: "block" }]);
});

test("a non-clipping ancestor lets descendants outside it still draw", () => {
  const card = box(
    { x: 0, y: 0, width: 200, height: 100, radius: 0 },
    {
      children: [
        { kind: "image", frame: { x: 0, y: 120, width: 200, height: 40, radius: 0 } },
      ],
    },
  );
  const bones = bonesFromTree(card);
  expect(bones).toEqual([{ x: 0, y: 120, width: 200, height: 40, radius: 0, kind: "image" }]);
});

test("a nested clip composes with its parent clip", () => {
  const tree = box(
    { x: 0, y: 0, width: 400, height: 400, radius: 0 },
    {
      clips: true,
      children: [
        box(
          { x: 100, y: 100, width: 200, height: 200, radius: 0 },
          {
            clips: true,
            children: [
              // Child extends past the inner clip and must be trimmed to [150..300] x [150..300].
              { kind: "image", frame: { x: 150, y: 150, width: 400, height: 400, radius: 0 } },
            ],
          },
        ),
      ],
    },
  );
  const bones = bonesFromTree(tree);
  expect(bones).toEqual([{ x: 150, y: 150, width: 150, height: 150, radius: 0, kind: "image" }]);
});

test("a descendant text update changes the fingerprint even when the wrapper size is unchanged", () => {
  // The wrapper frame stays the same across both trees. Only the text label's lines change.
  const frame = { x: 0, y: 0, width: 200, height: 120, radius: 0 };
  const before: MeasuredNode = box(frame, {
    children: [
      {
        kind: "text",
        frame: { x: 0, y: 0, width: 200, height: 20, radius: 0 },
        lines: [{ x: 0, y: 0, width: 80, height: 16, radius: 0 }],
      },
    ],
  });
  const after: MeasuredNode = box(frame, {
    children: [
      {
        kind: "text",
        frame: { x: 0, y: 0, width: 200, height: 20, radius: 0 },
        lines: [
          { x: 0, y: 0, width: 160, height: 16, radius: 0 },
          { x: 0, y: 20, width: 100, height: 16, radius: 0 },
        ],
      },
    ],
  });
  expect(fingerprintTree(before)).not.toBe(fingerprintTree(after));
  // Two equal trees fingerprint the same, so the native signature check reuses its cached path.
  expect(fingerprintTree(before)).toBe(fingerprintTree(before));
});

test("a descendant moving inside the wrapper changes the fingerprint", () => {
  const frame = { x: 0, y: 0, width: 200, height: 200, radius: 0 };
  const before: MeasuredNode = box(frame, {
    children: [{ kind: "image", frame: { x: 10, y: 10, width: 40, height: 40, radius: 0 } }],
  });
  const after: MeasuredNode = box(frame, {
    children: [{ kind: "image", frame: { x: 60, y: 10, width: 40, height: 40, radius: 0 } }],
  });
  expect(fingerprintTree(before)).not.toBe(fingerprintTree(after));
});

test("a descendant scrolled inside a clipping ancestor changes the fingerprint", () => {
  // The wrapper and the scroller keep the same frame; only the content's y offset changes.
  // The walk's rebuild must see the shift even though the wrapper laid out the same.
  const wrapper = (contentY: number): MeasuredNode =>
    box(
      { x: 0, y: 0, width: 200, height: 100, radius: 0 },
      {
        clips: true,
        children: [{ kind: "image", frame: { x: 0, y: contentY, width: 200, height: 40, radius: 0 } }],
      },
    );
  expect(fingerprintTree(wrapper(0))).not.toBe(fingerprintTree(wrapper(60)));
});
