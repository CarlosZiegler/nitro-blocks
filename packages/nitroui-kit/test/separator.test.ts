import { expect, test } from "bun:test";
import { resolveInset, separatorGeometry, separatorPrimitive } from "../src/components/separator/primitive";

test("separator has one part", () => {
  expect([...separatorPrimitive.parts]).toEqual(["root"]);
});

test("insets take a number for both ends or one end at a time", () => {
  expect(resolveInset(undefined)).toEqual({ insetStart: 0, insetEnd: 0 });
  expect(resolveInset(16)).toEqual({ insetStart: 16, insetEnd: 16 });
  expect(resolveInset({ start: 60 })).toEqual({ insetStart: 60, insetEnd: 0 });
});

test("a hairline keeps a one-point box scaled to one device pixel", () => {
  const horizontal = separatorGeometry({ orientation: "horizontal", thickness: 1 / 3, insetStart: 16, insetEnd: 0 });
  expect(horizontal.layout).toMatchObject({ height: 1, marginLeft: 16, marginRight: 0 });
  expect(horizontal.transform.scaleY).toBeCloseTo(1 / 3);
  expect(horizontal.transform.translateY).toBeCloseTo(-1 / 3);

  const vertical = separatorGeometry({ orientation: "vertical", thickness: 0.5, insetStart: 4, insetEnd: 4 });
  expect(vertical.layout).toMatchObject({ width: 1, marginTop: 4, marginBottom: 4 });
  expect(vertical.transform.scaleX).toBe(0.5);
});

test("a thick separator is one point and is not shifted", () => {
  const thick = separatorGeometry({ orientation: "horizontal", thickness: 1, insetStart: 0, insetEnd: 0 });
  expect(thick.transform).toEqual({ scaleY: 1, translateY: -0 });
});
