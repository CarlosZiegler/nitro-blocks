import { expect, test } from "bun:test";
import { createElement, Fragment, type ReactNode } from "react";
import { compileForRenderTest } from "./compiled-renderer";
import { createTheme } from "../src/theme/create-theme";
import type { KitTheme } from "../src/theme";
import { defaultTokens } from "../src/theme/tokens";

const { components, render, nativeHosts } = await compileForRenderTest<{
  ThemeProvider: typeof import("../src/theme").ThemeProvider;
  BottomActionBar: typeof import("../src/components/bottom-action-bar").BottomActionBar;
  ChoiceCard: typeof import("../src/components/choice-card").ChoiceCard;
  Timeline: typeof import("../src/components/timeline").Timeline;
}>(`
  export { ThemeProvider } from "../src/theme";
  export { BottomActionBar } from "../src/components/bottom-action-bar/bottom-action-bar";
  export { ChoiceCard } from "../src/components/choice-card/choice-card";
  export { Timeline } from "../src/components/timeline/timeline";
`);

const { ThemeProvider, BottomActionBar, ChoiceCard, Timeline } = components;

type Host = { label?: string; role?: string; expanded?: boolean; layout?: { gap?: number } };

function Track() {
  return null;
}

function screen(node: ReactNode, theme?: KitTheme) {
  render(createElement(ThemeProvider, { scheme: "light", theme }, node));
}

test("Timeline speaks the title and leaves extra children outside the sentence", () => {
  screen(createElement(
    Timeline.Root,
    { label: "Delivery" },
    createElement(
      Timeline.Item,
      {
        id: "out",
        title: "Out for delivery",
        description: "Courier is close",
        status: "current",
        time: "2:14 pm",
      },
      createElement(Track),
    ),
  ));
  const sentence = (nativeHosts("KitSemantics") as Host[]).find((host) => host.label?.includes("Out for delivery"));
  expect(sentence?.label).toContain("Courier is close");
  expect(sentence?.label).toContain("2:14 pm");
  expect(sentence?.label).toContain("Step 1 of 1");
  expect(sentence?.label).toContain("current");
  expect(sentence?.role).toBe("text");
});

test("Timeline keeps one unlabeled-role stop when a step has no extra children", () => {
  screen(createElement(Timeline.Root, {
    label: "Delivery",
    items: [{
      id: "out",
      title: "Out for delivery",
      description: "Courier is close",
      status: "current" as const,
      time: "2:14 pm",
    }],
  }));
  const sentence = (nativeHosts("KitSemantics") as Host[]).find((host) => host.label?.includes("Out for delivery"));
  expect(sentence?.label).toContain("Courier is close");
  expect(sentence?.label).toContain("Step 1 of 1");
  expect(sentence?.role).not.toBe("text");
  expect(sentence?.role).not.toBe("group");
});

test("Timeline uses the surface accent for a completed step and honors indicator theme overrides", () => {
  const step = createElement(Timeline.Root, {
    label: "Delivery",
    items: [{ id: "placed", title: "Placed", status: "done" }],
  });
  screen(step);
  expect(nativeHosts("Image")).toMatchObject([
    { image: { symbol: "checkmark" }, style: { tintColor: defaultTokens.light.colors.accent } },
  ]);
  screen(step, createTheme({
    components: { timeline: { parts: { indicator: { text: { color: "#075E37", fontSize: 16 } } } } },
  }));
  expect(nativeHosts("Image")).toMatchObject([
    { image: { symbol: "checkmark" }, layout: { width: 16, height: 16 }, style: { tintColor: "#075E37" } },
  ]);
});

test("ChoiceCard part children replace the default anatomy and still reveal detail", () => {
  screen(createElement(
    ChoiceCard.Root,
    { label: "Plan", defaultValue: ["yearly"] },
    createElement(
      ChoiceCard.Item,
      {
        value: "yearly",
        title: "Yearly",
        description: "Best for a full year",
        price: "$96",
        compareAt: "$144",
        badge: "Save 20%",
        detail: "Billed once a year.",
      },
      createElement(ChoiceCard.Indicator),
      createElement(ChoiceCard.Title),
      createElement(ChoiceCard.Description),
      createElement(ChoiceCard.Price),
      createElement(ChoiceCard.Badge),
      createElement(ChoiceCard.Content),
    ),
  ));
  const collapsibles = nativeHosts("KitCollapsible") as Host[];
  expect(collapsibles).toHaveLength(1);
  expect(collapsibles[0]?.expanded).toBe(true);
  const radios = (nativeHosts("KitSemantics") as Host[]).filter((host) => host.role === "radio");
  expect(radios).toHaveLength(1);
  expect(radios[0]?.label).toContain("Yearly");
  expect(nativeHosts("Text").map((host) => host.children).sort()).toEqual([
    "$144", "$96", "Best for a full year", "Billed once a year.", "Save 20%", "Yearly",
  ]);
});

test("card families apply theme defaults, variant and size recipes, and local styles", () => {
  const theme = createTheme({
    components: {
      bottomActionBar: { parts: { root: { layout: { gap: 11 } } } },
      choiceCard: {
        parts: { root: { layout: { gap: 12 } } },
        variants: { grid: { root: { layout: { gap: 13 } } } },
        sizes: { lg: { root: { layout: { gap: 14 } } } },
      },
      timeline: { variants: { horizontal: { root: { layout: { gap: 15 } } } } },
    },
  });
  screen(createElement(
    Fragment,
    null,
    createElement(BottomActionBar.Root, {
      label: "Dock", actionLabel: "Pay", onAction() {}, children: createElement(Track),
    }),
    createElement(ChoiceCard.Root, { label: "List" }),
    createElement(ChoiceCard.Root, { label: "Grid", variant: "grid" }),
    createElement(ChoiceCard.Root, { label: "Large grid", variant: "grid", size: "lg" }),
    createElement(ChoiceCard.Root, {
      label: "Custom grid", variant: "grid", size: "lg", styles: { root: () => ({ layout: { gap: 16 } }) },
    }),
    createElement(Timeline.Root, { label: "Milestones", orientation: "horizontal" }),
  ), theme);

  const gaps = Object.fromEntries((nativeHosts("KitSemantics") as Host[])
    .filter((host) => host.role === "group")
    .map((host) => [host.label, host.layout?.gap]));
  expect(gaps).toEqual({ Dock: 11, List: 12, Grid: 13, "Large grid": 14, "Custom grid": 16, Milestones: 15 });
});
