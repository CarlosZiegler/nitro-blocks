import { expect, test } from "bun:test";
import type { ActionDetails, ActionSource } from "../src/core";
import { resolvePartStyle } from "../src/parts";
import { defaultTokens } from "../src/theme/tokens";
import {
  createListRowSelection,
  listRowAgentCanPress,
  listRowRole,
  pressListRow,
  resolveAccessory,
  selectListRow,
  spokenRowLabel,
  trailingPlacement,
} from "../src/components/list-row/primitive";
import { createElement } from "react";
import { minTouchTarget } from "../src/native/semantics/touch-target";
import {
  dividerInset,
  listRowMetrics,
  listRowStyles,
  listSectionStyles,
} from "../src/components/list-row/styles";

const tokens = defaultTokens.light;
const rowState = { disabled: false, selected: false, interactive: true, inset: true };

test("a list row delivers one press with its source and respects cancellation", () => {
  const sources: ActionSource[] = [];
  expect(pressListRow({ disabled: false }, "agent", (details) => sources.push(details.source))).toBe("accepted");
  expect(pressListRow({ disabled: false }, "api", (details) => details.preventDefault())).toBe("refused");
  expect(pressListRow({ disabled: true }, "user", () => sources.push("user"))).toBe("disabled");
  expect(sources).toEqual(["agent"]);
});

test("a choice row selects through the same gate and is unavailable without a handler", () => {
  const sources: ActionSource[] = [];
  expect(selectListRow({ disabled: false }, "user", (details) => sources.push(details.source))).toBe("accepted");
  expect(selectListRow({ disabled: true }, "agent", () => sources.push("agent"))).toBe("disabled");
  expect(selectListRow({ disabled: false }, "user")).toBe("unavailable");
  expect(sources).toEqual(["user"]);
});

test("choice observers see one request and controlled rows only read the committed selection", () => {
  const sources: ActionSource[] = [];
  let selected: boolean | undefined;
  let prevent = false;
  const onSelect = (details: ActionDetails) => {
    sources.push(details.source);
    if (prevent) details.preventDefault();
  };
  const read = () => ({ disabled: false, selected, onSelect });
  const uncontrolled = createListRowSelection(read);
  expect(uncontrolled.change(true, "api")).toBe("accepted");
  expect(uncontrolled.get()).toBe(true);
  expect(uncontrolled.change(true, "api")).toBe("accepted");
  selected = false;
  const controlled = createListRowSelection(read);
  expect(controlled.change(true, "agent")).toBe("requested");
  expect(controlled.get()).toBe(false);
  prevent = true;
  expect(controlled.change(true, "user")).toBe("refused");
  selected = true;
  expect(controlled.get()).toBe(true);
  expect(sources).toEqual(["api", "agent", "user"]);
});

test("a danger row exposes agent press only with confirmation", () => {
  expect(listRowAgentCanPress("danger", true, false)).toBe(false);
  expect(listRowAgentCanPress("danger", true, true)).toBe(true);
  expect(listRowAgentCanPress("danger", false, true)).toBe(false);
  expect(listRowAgentCanPress("default", true, false)).toBe(true);
  expect(listRowAgentCanPress("choice", true, true)).toBe(false);
});

test("rows announce the role of what they do", () => {
  expect(listRowRole("choice", false)).toBe("radio");
  expect(listRowRole("default", true)).toBe("button");
  expect(listRowRole("danger", true)).toBe("button");
  expect(listRowRole("default", false)).toBe("text");
});

test("a selected choice shows a checkmark unless another accessory is set", () => {
  expect(resolveAccessory(undefined, "choice", true)).toBe("checkmark");
  expect(resolveAccessory(undefined, "choice", false)).toBe("none");
  expect(resolveAccessory("chevron", "choice", true)).toBe("chevron");
  expect(resolveAccessory(undefined, "default", true)).toBe("none");
});

test("VoiceOver reads the title and description as one name", () => {
  expect(spokenRowLabel("Wi-Fi", "Home network")).toBe("Wi-Fi, Home network");
  expect(spokenRowLabel("Wi-Fi", undefined)).toBe("Wi-Fi");
});

test("dividers start under the text, past the icon tile when there is one", () => {
  expect(dividerInset("md", false)).toBe(listRowMetrics.md.padding);
  expect(dividerInset("md", true)).toBe(listRowMetrics.md.padding + listRowMetrics.md.icon + listRowMetrics.md.gap);
});

test("rows keep at least a 44 pt target and dim when disabled", () => {
  for (const size of ["sm", "md", "lg"] as const) {
    const row = resolvePartStyle("row", { tokens, variant: "default", size, state: rowState }, listRowStyles, undefined);
    expect(row.layout.minHeight).toBeGreaterThanOrEqual(44);
  }
  const disabled = resolvePartStyle(
    "row",
    { tokens, variant: "default", size: "md", state: { ...rowState, disabled: true } },
    listRowStyles,
    undefined,
  );
  expect(disabled.style.opacity).toBe(tokens.opacity.disabled);
  const danger = resolvePartStyle("title", { tokens, variant: "danger", size: "md", state: rowState }, listRowStyles, undefined);
  expect(danger.text.color).toBe(tokens.colors.danger);
});

test("inset-grouped sections are rounded cards on a surface token; transparent sections are not", () => {
  const section = resolvePartStyle("section", { tokens, variant: "default", size: "md", state: { inset: true } }, listSectionStyles, undefined);
  expect(section.style.background).toBe(tokens.colors.surface);
  expect(section.style.cornerRadius).toBe(tokens.radius.card);
  const plain = resolvePartStyle("section", { tokens, variant: "transparent", size: "md", state: { inset: true } }, listSectionStyles, undefined);
  expect(plain.style.background).toBeUndefined();
});

test("decorative trailing content stays inside the row; controls get their own target", () => {
  const Glyph = () => null;
  const Control = () => null;
  const isGlyph = (child: unknown) => (child as { type?: unknown }).type === Glyph;
  const glyph = createElement(Glyph);
  const control = createElement(Control);
  expect(trailingPlacement(undefined, "3 new", isGlyph)).toBe("inside");
  expect(trailingPlacement(undefined, 3, isGlyph)).toBe("inside");
  expect(trailingPlacement(undefined, glyph, isGlyph)).toBe("inside");
  expect(trailingPlacement(undefined, ["2", glyph], isGlyph)).toBe("inside");
  expect(trailingPlacement(undefined, control, isGlyph)).toBe("outside");
  expect(trailingPlacement(undefined, [glyph, control], isGlyph)).toBe("outside");
  // The explicit prop wins both ways.
  expect(trailingPlacement(true, control, isGlyph)).toBe("inside");
  expect(trailingPlacement(false, glyph, isGlyph)).toBe("outside");
});

test("touch targets follow each platform's minimum", () => {
  expect(minTouchTarget("ios")).toBe(44);
  expect(minTouchTarget("android")).toBe(48);
});
