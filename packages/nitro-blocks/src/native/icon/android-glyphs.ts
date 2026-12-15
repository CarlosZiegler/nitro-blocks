/**
 * The glyphs the kit draws where SF Symbols don't exist (Android). Each name is an SVG in
 * `./glyphs`, drawn for the kit and licensed with it under MIT. The NitroUI bundler turns an
 * imported SVG into an Android vector drawable, so the glyph tints like any other image.
 */
export const androidGlyphNames = [
  "chevron-right",
  "chevron-left",
  "chevron-down",
  "chevron-up",
  "checkmark",
  "xmark",
  "xmark-circle-fill",
  "magnifyingglass",
  "ellipsis",
  "plus",
  "minus",
  "arrow-up-right",
  "delete-left",
  "info-circle-fill",
  "checkmark-circle-fill",
  "exclamationmark-triangle-fill",
  "exclamationmark-octagon-fill",
  "tray",
  "star-fill",
  "square-and-arrow-up",
  "square-and-arrow-down",
  "square-and-pencil",
  "arrow-clockwise",
  "arrow-left-arrow-right",
  "arrow-up-arrow-down",
  "line-3-horizontal",
  "line-3-horizontal-decrease",
  "list-bullet",
  "person-fill",
  "bell-fill",
  "play-fill",
  "lock-fill",
] as const;

export type AndroidGlyphName = (typeof androidGlyphNames)[number];

/** SF Symbol names that share a glyph with another name, e.g. the leading-edge chevron. */
const aliases: Readonly<Record<string, AndroidGlyphName>> = {
  "chevron.forward": "chevron-right",
  "chevron.backward": "chevron-left",
  "xmark.circle": "xmark-circle-fill",
  "multiply": "xmark",
  "checkmark.circle": "checkmark-circle-fill",
  "info.circle": "info-circle-fill",
  "info": "info-circle-fill",
  "exclamationmark.triangle": "exclamationmark-triangle-fill",
  "exclamationmark.octagon": "exclamationmark-octagon-fill",
  "xmark.octagon": "exclamationmark-octagon-fill",
  "xmark.octagon.fill": "exclamationmark-octagon-fill",
  "ellipsis.circle": "ellipsis",
  "plus.circle": "plus",
  "minus.circle": "minus",
  "star": "star-fill",
  "square.and.arrow.up.fill": "square-and-arrow-up",
  "square.and.arrow.down.fill": "square-and-arrow-down",
  "arrow.down.to.line": "square-and-arrow-down",
  "pencil": "square-and-pencil",
  "arrow.triangle.2.circlepath": "arrow-clockwise",
  "arrow.counterclockwise": "arrow-clockwise",
  "line.3.horizontal.decrease.circle": "line-3-horizontal-decrease",
  "line.horizontal.3": "line-3-horizontal",
  "person": "person-fill",
  "person.crop.circle": "person-fill",
  "bell": "bell-fill",
  "bell.badge.fill": "bell-fill",
  "play": "play-fill",
  "lock": "lock-fill",
  "delete.backward": "delete-left",
};

const glyphSet: ReadonlySet<string> = new Set(androidGlyphNames);

/**
 * The kit glyph that stands in for an SF Symbol on Android, or `undefined` when the kit has none.
 * The kit's own affordances (chevrons, checkmark, close, clear, search, more, the intent badges)
 * always resolve; app-specific symbols need the `fallback` prop of `Icon`.
 */
export function androidGlyphName(symbol: string): AndroidGlyphName | undefined {
  const alias = aliases[symbol];
  if (alias) return alias;
  const name = symbol.replaceAll(".", "-");
  return glyphSet.has(name) ? (name as AndroidGlyphName) : undefined;
}
