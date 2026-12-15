import { afterEach, expect, test } from "bun:test";
import { createElement, type ReactNode } from "react";
import { defaultTokens } from "../src/theme/tokens";
import { compileForRenderTest } from "./compiled-renderer";

// Android has no SF Symbols: the row draws the kit glyph, the app's fallback, or no tile at all.
const { components, render, nativeHosts } = await compileForRenderTest<{
  ListGroup: typeof import("../src/components/list-row").ListGroup;
  ListRow: typeof import("../src/components/list-row").ListRow;
  dividerInset: typeof import("../src/components/list-row").dividerInset;
}>(`
  export { ListGroup, ListRow, dividerInset } from "../src/components/list-row";
`, {
  adjustStubs: (stubs) => ({
    ...stubs,
    "nitro-ui-core": 'export const Platform = { OS: "android" };',
    "nitro-ui-renderer": stubs["nitro-ui-renderer"]!
      .replace(
        "export const View = ({ ref, children }) => {",
        "export const View = ({ ref, children, ...props }) => { (globalThis.__views ??= []).push(props);",
      ),
  }),
});
const { ListGroup, ListRow, dividerInset } = components;
const accent = defaultTokens.light.colors.accent;
const separator = defaultTokens.light.colors.separator;

type Drawn = { __views?: { style?: { background?: unknown }; layout?: { marginLeft?: number } }[] };
function draw(node: Parameters<typeof render>[0]) {
  const scope = globalThis as Drawn;
  scope.__views = [];
  render(node);
  return {
    tiles: scope.__views.filter(({ style }) => style?.background === accent).length,
    images: nativeHosts("Image").map(({ image }) => image),
    insets: scope.__views.filter(({ style }) => style?.background === separator).map(({ layout }) => layout?.marginLeft),
  };
}

afterEach(() => render(null));

test("a symbol without an Android glyph leaves no blank tile", () => {
  expect(draw(createElement(ListRow.Root, { label: "Wi-Fi", icon: "wifi" }))).toMatchObject({ tiles: 0, images: [] });
  const custom = createElement(ListRow.Icon, { symbol: "wifi" });
  expect(draw(createElement(ListRow.Root, { label: "Wi-Fi" }, custom))).toMatchObject({ tiles: 0, images: [] });
});

test("a symbol the kit draws on Android keeps its tile and glyph", () => {
  const { tiles, images } = draw(createElement(ListRow.Root, { label: "Alerts", icon: "bell.fill" }));
  expect(tiles).toBe(1);
  expect(images).toHaveLength(1);
  expect(String(images[0])).toEndWith("bell-fill.svg");
});

test("iconFallback draws the tile for a symbol the kit has no glyph for", () => {
  const fallback = "wifi.svg" as unknown as never;
  expect(draw(createElement(ListRow.Root, { label: "Wi-Fi", icon: "wifi", iconFallback: fallback })))
    .toMatchObject({ tiles: 1, images: ["wifi.svg"] });
  const custom = createElement(ListRow.Icon, { symbol: "wifi", fallback });
  expect(draw(createElement(ListRow.Root, { label: "Wi-Fi" }, custom))).toMatchObject({ tiles: 1, images: ["wifi.svg"] });
});

test("compound rows inset the section divider only when leading content is drawn", () => {
  const fallback = "wifi.svg" as unknown as never;
  const row = (label: string, leading: ReactNode) =>
    createElement(ListGroup.Item, { label }, leading, createElement(ListGroup.Title, null, label));

  const { insets } = draw(createElement(ListGroup.Root, { size: "md" },
    createElement(ListGroup.Item, { label: "First row" }),
    row("Wi-Fi without a glyph", createElement(ListGroup.Icon, { symbol: "wifi" })),
    row("Wi-Fi with a fallback", createElement(ListGroup.Icon, { symbol: "wifi", fallback })),
    row("Alerts", createElement(ListGroup.Icon, { symbol: "bell.fill" })),
    row("Custom leading", createElement(ListGroup.Leading, {
      children: createElement(ListGroup.Title, null, "Star"),
    })),
  ));
  expect(insets).toEqual([
    dividerInset("md", false),
    dividerInset("md", true),
    dividerInset("md", true),
    dividerInset("md", true),
  ]);
});
