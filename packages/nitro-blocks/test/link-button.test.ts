import { describe, expect, test } from "bun:test";
import { createRegistry } from "../src/agent/registry";
import type { ActionSource } from "../src/core";
import {
  isExternal,
  linkAgentMetadata,
  linkButtonPrimitive,
  linkRole,
  pressLink,
} from "../src/components/link-button/primitive";
import { linkButtonStyles, linkTextVariant } from "../src/components/link-button/styles";
import { defaultTokens } from "../src/theme/tokens";

const enabled = { disabled: false };

test("a link button names its parts and takes its role from the destination", () => {
  expect(linkButtonPrimitive.parts).toEqual(["root", "label", "icon"]);
  expect(linkRole("https://example.com")).toBe("link");
  expect(linkRole(undefined)).toBe("button");
});

test("a signed destination stays out of the agent snapshot and its text search", () => {
  const href = "https://example.com/download?signature=private-token#private-fragment";
  const registry = createRegistry();
  registry.setForeground("downloads");
  let description: string | undefined;
  registry.register("downloads", [], () => ({
    component: "LinkButton",
    name: "Download",
    ...linkAgentMetadata(href, description),
  }));
  expect(registry.snapshot()[0]).toMatchObject({ role: "link", text: undefined, value: undefined });
  expect(JSON.stringify(registry.snapshot())).not.toContain(href);
  expect(registry.query({ text: "private-token" })).toEqual([]);
  description = "Monthly statement";
  expect(registry.query({ text: "Monthly statement" })[0]).toMatchObject({
    role: "link", text: description, value: undefined,
  });
});

test("web destinations show the external glyph unless the owner decides", () => {
  expect(isExternal("https://example.com", undefined)).toBe(true);
  expect(isExternal("HTTP://example.com", undefined)).toBe(true);
  expect(isExternal("mailto:team@example.com", undefined)).toBe(false);
  expect(isExternal("https://example.com", false)).toBe(false);
  expect(isExternal(undefined, true)).toBe(true);
});

describe("pressLink", () => {
  test("runs onPress, then opens the destination once with the source", async () => {
    const opened: string[] = [];
    const sources: ActionSource[] = [];
    const open = async (url: string) => {
      opened.push(url);
    };
    expect(
      pressLink(enabled, "agent", {
        href: "https://example.com/terms",
        onPress: (details) => sources.push(details.source),
        open,
      }),
    ).toBe("accepted");
    expect(opened).toEqual(["https://example.com/terms"]);
    expect(sources).toEqual(["agent"]);
  });

  test("preventDefault keeps the destination closed and refuses the press", () => {
    const opened: string[] = [];
    const status = pressLink(enabled, "user", {
      href: "https://example.com",
      onPress: (details) => details.preventDefault(),
      open: async (url) => {
        opened.push(url);
      },
    });
    expect(status).toBe("refused");
    expect(opened).toEqual([]);
  });

  test("a button-style link only runs onPress; disabled does nothing", () => {
    const sources: ActionSource[] = [];
    const open = async () => {
      throw new Error("Unexpected open");
    };
    expect(pressLink(enabled, "api", { onPress: (d) => sources.push(d.source), open })).toBe("accepted");
    expect(
      pressLink({ disabled: true }, "user", {
        href: "https://example.com",
        onPress: () => sources.push("user"),
        open,
      }),
    ).toBe("disabled");
    expect(pressLink(enabled, "user", { open })).toBe("unavailable");
    expect(sources).toEqual(["api"]);
  });

  test("a destination no app can open reaches onOpenError and never rejects unhandled", async () => {
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", record);
    const failure = new Error("No app opens this URL");
    const errors: unknown[] = [];
    const open = () => Promise.reject(failure);
    expect(pressLink(enabled, "user", { href: "unknown://x", open, onOpenError: (e) => errors.push(e) })).toBe(
      "accepted",
    );
    expect(pressLink(enabled, "user", { href: "unknown://x", open })).toBe("accepted");
    const malformed = new Error("not a valid URL");
    const throwing = () => {
      throw malformed;
    };
    expect(
      pressLink(enabled, "user", { href: "%", open: throwing, onOpenError: (e) => errors.push(e) }),
    ).toBe("accepted");
    await new Promise((resolve) => setTimeout(resolve, 0));
    process.off("unhandledRejection", record);
    expect(errors).toEqual([failure, malformed]);
    expect(unhandled).toEqual([]);
  });
});

test("links use the link color and the text style of their size", () => {
  for (const tokens of [defaultTokens.light, defaultTokens.dark]) {
    for (const size of ["sm", "md", "lg"] as const) {
      const context = { tokens, variant: "link" as const, size, state: enabled };
      const label = linkButtonStyles.label?.(context).text;
      expect(label?.color).toBe(tokens.colors.link);
      expect(label?.fontSize).toBe(tokens.text[linkTextVariant[size]].fontSize);
      expect(linkButtonStyles.icon?.(context).text?.color).toBe(tokens.colors.link);
    }
  }
  const disabled = { tokens: defaultTokens.light, variant: "link" as const, size: "md" as const, state: { disabled: true } };
  expect(linkButtonStyles.root?.(disabled).style?.opacity).toBe(defaultTokens.light.opacity.disabled);
});
