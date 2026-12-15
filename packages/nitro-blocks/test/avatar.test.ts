import { expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import {
  avatarAgentIdentity,
  avatarGroupItemKey,
  avatarGroupLayout,
  avatarPixels,
  avatarSwatchFor,
  initialsFor,
  normalizeAvatarSize,
  resolveAvatarInitialStatus,
  shouldShowAvatarFallback,
  shouldShowAvatarImage,
  transitionAvatarStatus,
  type AvatarImageStatus,
} from "../src/components/avatar/primitive";

test("avatar computes initials and deterministic swatches per scheme", () => {
  expect(initialsFor("Amara Linden")).toBe("AL");
  expect(initialsFor("Gemma Rose Marlow Holt")).toBe("GH");
  expect(initialsFor("Juno")).toBe("JU");
  expect(initialsFor("   ")).toBe("");
  expect(initialsFor(undefined)).toBe("");

  const lightA = avatarSwatchFor("Amara Linden", "light");
  const lightB = avatarSwatchFor("  Amara Linden  ", "light");
  expect(lightA).toEqual(lightB);
  expect(avatarSwatchFor("Amara Linden", "dark")).not.toEqual(lightA);
});

test("avatar normalizes sizes and manages image vs fallback visibility", () => {
  expect(normalizeAvatarSize(undefined)).toBe("40");
  expect(normalizeAvatarSize(32)).toBe("32");
  expect(normalizeAvatarSize("96")).toBe("96");
  expect(normalizeAvatarSize("sm")).toBe("sm");
  expect(avatarPixels("64")).toBe(64);
  expect(avatarPixels("sm")).toBe(32);
  expect(avatarPixels("md")).toBe(40);
  expect(avatarPixels("lg")).toBe(64);
  expect(avatarPixels("xl")).toBe(96);

  expect(resolveAvatarInitialStatus(false, false)).toBe("idle");
  expect(resolveAvatarInitialStatus(true, false)).toBe("loaded");
  expect(resolveAvatarInitialStatus(true, true)).toBe("loading");

  expect(shouldShowAvatarImage(true, "loaded")).toBe(true);
  expect(shouldShowAvatarFallback(true, "loaded")).toBe(false);

  expect(shouldShowAvatarImage(true, "loading")).toBe(true);
  expect(shouldShowAvatarFallback(true, "loading")).toBe(true);

  expect(shouldShowAvatarImage(true, "error")).toBe(false);
  expect(shouldShowAvatarFallback(true, "error")).toBe(true);

  expect(shouldShowAvatarImage(false, "idle")).toBe(false);
  expect(shouldShowAvatarFallback(false, "idle")).toBe(true);
});

test("avatar group wrappers keep the child's key", () => {
  expect(avatarGroupItemKey("ada", 1)).toBe("ada");
  expect(avatarGroupItemKey(null, 1)).toBe("index:1");
  expect(avatarGroupItemKey(undefined, 0)).toBe("index:0");
  expect(avatarGroupItemKey("", 2)).toBe("index:2");
});

test("avatar group keeps a stack inside the cap and collapses the rest", () => {
  expect(avatarGroupLayout(2, 3)).toEqual({ visible: 2, overflow: 0 });
  expect(avatarGroupLayout(3, 3)).toEqual({ visible: 3, overflow: 0 });
  expect(avatarGroupLayout(5, 3)).toEqual({ visible: 2, overflow: 3 });
  expect(avatarGroupLayout(1, 1)).toEqual({ visible: 1, overflow: 0 });
  expect(avatarGroupLayout(4, 1)).toEqual({ visible: 0, overflow: 4 });
});

test("the Android avatar overflow hides its visual count from accessibility", async () => {
  const source = await Bun.file(new URL("../src/components/avatar/avatar-group.tsx", import.meta.url)).text();
  expect(source).toMatch(
    /Platform\.OS === "android" \? \(\s*<Semantics accessibilityHidden>\{overflowVisual\}<\/Semantics>/,
  );
});

test("avatar identity always reflects sourceKey changes even when agentId is stable", () => {
  expect(avatarAgentIdentity("row-avatar", "user-1")).toBe("row-avatar:user-1");
  expect(avatarAgentIdentity("row-avatar", "user-2")).toBe("row-avatar:user-2");
  expect(avatarAgentIdentity("row-avatar", "user-1")).not.toBe(
    avatarAgentIdentity("row-avatar", "user-2"),
  );
  expect(avatarAgentIdentity(undefined, "user-1")).toBe("user-1");
  expect(avatarAgentIdentity("profile", undefined)).toBe("profile");
  expect(avatarAgentIdentity(undefined, undefined)).toBeUndefined();
});

test("avatar status transitions pass source details, honor preventDefault, and return requested when controlled", () => {
  let committed: AvatarImageStatus = "loading";
  const events: { status: AvatarImageStatus; source: ActionSource }[] = [];

  expect(
    transitionAvatarStatus({
      current: committed,
      next: "loaded",
      controlled: false,
      source: "api",
      onStatusChange: (status, details) => {
        events.push({ status, source: details.source });
        details.preventDefault();
      },
      commit: (next) => {
        committed = next;
      },
    }),
  ).toBe("refused");
  expect(committed).toBe("loading");

  expect(
    transitionAvatarStatus({
      current: committed,
      next: "loaded",
      controlled: true,
      source: "user",
      onStatusChange: (status, details) => {
        events.push({ status, source: details.source });
      },
      commit: (next) => {
        committed = next;
      },
    }),
  ).toBe("requested");
  expect(committed).toBe("loading");

  expect(
    transitionAvatarStatus({
      current: committed,
      next: "error",
      controlled: false,
      source: "api",
      onStatusChange: (status, details) => {
        events.push({ status, source: details.source });
      },
      commit: (next) => {
        committed = next;
      },
    }),
  ).toBe("accepted");
  expect(committed).toBe("error");
  expect(events).toEqual([
    { status: "loaded", source: "api" },
    { status: "loaded", source: "user" },
    { status: "error", source: "api" },
  ]);
});
