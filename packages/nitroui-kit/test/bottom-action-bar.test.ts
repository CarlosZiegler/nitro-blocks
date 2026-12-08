import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "bun:test";
import {
  contentOccludes,
  dockInset,
  formatRollingValue,
  pressDock,
  rollingColumns,
} from "../src/components/bottom-action-bar/primitive";

const kit = join(dirname(fileURLToPath(import.meta.url)), "..");

function runHost(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed\n${result.stdout}\n${result.stderr}`);
  }
}

test("BottomActionBar insets clear the keyboard without stacking the safe area", () => {
  expect(dockInset(120, 34, false)).toEqual({ marginBottom: 0, paddingBottom: 34 });
  expect(dockInset(120, 34, true)).toEqual({ marginBottom: 120, paddingBottom: 0 });
  expect(dockInset(0, 34, true)).toEqual({ marginBottom: 0, paddingBottom: 34 });
  expect(dockInset(0, 0, true)).toEqual({ marginBottom: 0, paddingBottom: 0 });
});

test("BottomActionBar occlusion uses a one-point slop", () => {
  expect(contentOccludes(100, 98)).toBe(true);
  expect(contentOccludes(99, 98)).toBe(false);
  expect(contentOccludes(98, 98)).toBe(false);
});

test("BottomActionBar press blocks a disabled or busy dock and can be refused", () => {
  const calls: string[] = [];
  expect(pressDock(true, false, "user", () => calls.push("disabled"))).toBe("disabled");
  expect(pressDock(false, true, "agent", () => calls.push("busy"))).toBe("disabled");
  expect(calls).toEqual([]);
  expect(
    pressDock(false, false, "api", (details) => {
      calls.push(details.source);
    }),
  ).toBe("accepted");
  expect(
    pressDock(false, false, "user", (details) => {
      details.preventDefault();
    }),
  ).toBe("refused");
  expect(calls).toEqual(["api"]);
});

test("BottomActionBar rolls only the digits that changed", () => {
  expect(formatRollingValue(12.345)).toBe(
    new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(12.345),
  );
  expect(rollingColumns("$12", "$96")).toEqual([
    { from: "$", to: "$", rolls: false },
    { from: "1", to: "9", rolls: true },
    { from: "2", to: "6", rolls: true },
  ]);
  expect(rollingColumns("$12", "$120")).toEqual([
    { from: "", to: "$", rolls: false },
    { from: "$", to: "1", rolls: false },
    { from: "1", to: "2", rolls: true },
    { from: "2", to: "0", rolls: true },
  ]);
  expect(rollingColumns("12", "12").every((column) => column.rolls === false)).toBe(true);
  expect(rollingColumns("A1", "B2").map((column) => column.rolls)).toEqual([false, true]);
});

test("BottomActionBar measures the content bottom once and keeps the app scroll listener", () => {
  const swift = readFileSync(join(kit, "ios/layout/HybridNativeDockBar.swift"), "utf8");
  expect(swift).toContain("scroll.convert(CGPoint(x: 0, y: scroll.contentSize.height), to: parent)");
  expect(swift.includes("contentSize.height - scroll.contentOffset")).toBe(false);

  const kotlin = readFileSync(join(kit, "android/src/main/java/com/margelo/nitro/uikit/layout/HybridNativeDockBar.kt"), "utf8");
  expect(kotlin.includes("setOnScrollChangeListener")).toBe(false);
  expect(kotlin).toContain("import com.margelo.nitro.core.callOnUI");
  expect(kotlin).toContain("addOnScrollChangedListener");
  expect(kotlin).toContain("removeOnScrollChangedListener");
  expect(kotlin).toContain("is ScrollView");

  const dir = mkdtempSync(join(tmpdir(), "dock-overlap-"));
  try {
    const binary = join(dir, "dock-overlap");
    runHost("swiftc", [
      "-parse-as-library",
      join(kit, "ios/layout/DockOverlap.swift"),
      join(kit, "test/ios/DockOverlapMain.swift"),
      "-o",
      binary,
    ]);
    runHost(binary, []);
    const jar = join(dir, "dock.jar");
    runHost("kotlinc", [
      join(kit, "android/src/main/java/com/margelo/nitro/uikit/layout/DockOverlap.kt"),
      join(kit, "test/android/DockOverlapMain.kt"),
      "-include-runtime",
      "-d",
      jar,
    ]);
    runHost("java", ["-cp", jar, "com.margelo.nitro.uikit.DockOverlapMainKt"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);
