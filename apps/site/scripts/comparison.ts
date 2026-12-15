import { catalog, categories, type CatalogCategory } from "../src/data/catalog";
import { hasFamilyExports } from "./exports";

export const kits = [
  { id: "sdk", label: "Nitro Blocks", href: null, description: "Components for the NitroUI renderer, with native hosts and typed controllers." },
  { id: "kitA", label: "Kit A", href: null, description: "A cross-platform component system with open-source components and a paid tier." },
  { id: "kitB", label: "gluestack-ui", href: "https://gluestack.io/ui/docs", description: "A utility-first component library for React Native." },
  { id: "kitC", label: "Expo UI", href: "https://docs.expo.dev/versions/latest/sdk/ui/", description: "A library that wraps the two platforms’ native declarative controls." },
] as const;

export const paidTierLabel = "Kit A Pro";

type Kit = (typeof kits)[number]["id"];
type Support = "full" | "none" | { partial: string };

type Row = {
  label: string;
  group: CatalogCategory | "additional";
  slug?: string;
  cells: Record<Kit, Support>;
  kitAHasPaidMatch?: boolean;
};

const yes = "full";
const no = "none";
const partial = (reason: string): Support => ({ partial: reason });

function family(slug: string, label: string, kitB: Support, overrides: Partial<Record<"kitA" | "kitC", Support>> = {}): Row {
  const entry = catalog.find((item) => item.slug === slug);
  if (!entry) throw new Error(`Unknown comparison family: ${slug}`);
  return {
    label, slug, group: entry.category,
    kitAHasPaidMatch: entry.kitA.some((name) => name.endsWith(" (Pro)")),
    cells: {
      sdk: hasFamilyExports(slug) ? yes : no,
      kitA: entry.kitA.length ? yes : no,
      kitB,
      kitC: entry.kitC.length ? yes : no,
      ...overrides,
    },
  };
}

function additional(label: string, sdk: Support, kitA: Support, kitB: Support, kitC: Support, kitAHasPaidMatch = false): Row {
  return { label, group: "additional", cells: { sdk, kitA, kitB, kitC }, kitAHasPaidMatch };
}

// The crosswalk in the package supplies direct A/C matches. Overrides qualify narrower matches.
// Non-family rows use the same denominator as family rows.
const rows: Row[] = [
  family("button", "Button", yes),
  family("icon-button", "Icon button", yes),
  family("close-button", "Dismiss button", partial("Available inside a modal.")),
  family("link-button", "Link", yes),
  family("toggle-button", "Toggle button", no),
  family("floating-action-button", "Floating action button", yes),
  family("bottom-action-bar", "Bottom action bar", no),
  family("pressable-feedback", "Press feedback", yes),
  family("text-field", "Labeled text field", yes),
  family("input", "Text input", yes),
  family("secure-field", "Password input", yes),
  family("text-area", "Multiline input", yes),
  family("search-field", "Search field", partial("An input can show a search icon. Clear and cancel require application code.")),
  family("autocomplete", "Autocomplete", no),
  family("input-group", "Input with adornments", yes),
  family("input-otp", "One-time code entry", no),
  family("label", "Field label", yes),
  family("description", "Field helper text", yes),
  family("field-error", "Field error message", yes),
  family("control-field", "Labeled control", yes),
  family("checkbox", "Checkbox", yes),
  family("switch", "Switch", yes),
  family("radio-group", "Radio group", yes),
  family("choice-card", "Choice card", no),
  family("segmented-control", "Segmented control", no),
  family("slider", "Slider", yes),
  family("range-slider", "Range slider with histogram", no),
  family("stepper", "Numeric stepper", no),
  family("color-picker", "Color picker", no),
  family("select", "Option picker", yes),
  family("date-picker", "Date picker", yes),
  family("time-picker", "Time picker", yes),
  family("date-range-picker", "Date range selection", yes),
  family("calendar", "Inline calendar", yes),
  family("list-row", "Grouped list rows", no),
  family("swipe-actions", "Swipe actions", no),
  family("reorderable-list", "Reorderable list", no),
  family("grid", "Recycled grid", partial("A layout grid that does not recycle its items.")),
  family("reorderable-grid", "Reorderable grid with edit mode", no),
  family("data-table", "Data table", yes),
  family("chat", "Chat interface", yes),
  family("chip", "Selectable or removable chip", no),
  family("tag-group", "Tag group", no),
  family("menu", "Menu", yes),
  family("accordion", "Accordion / disclosure", yes),
  family("tabs", "Tabs", yes),
  family("navigation-drawer", "Navigation drawer", yes),
  family("carousel", "Carousel", no, { kitC: partial("A horizontal pager pages full-width content without peeks, loop or autoplay.") }),
  family("dialog", "Dialog", yes),
  family("action-sheet", "Action sheet", yes, { kitA: partial("A bottom sheet supplies the container for a list of actions.") }),
  family("sheet", "Bottom sheet", yes),
  family("persistent-sheet", "Persistent sheet over live content", no, {
    kitA: partial("A bottom sheet with detents that dims the content behind it."),
    kitC: partial("The SwiftUI sheet can keep the content behind it interactive. The Compose sheet is modal."),
  }),
  family("popover", "Popover", yes),
  family("tooltip", "Tooltip", yes, { kitA: partial("The reviewed catalog includes an anchored popover for text.") }),
  family("toast", "Toast / snackbar", yes),
  family("alert", "Inline alert", yes),
  family("progress", "Progress bar and spinner", yes),
  family("timeline", "Timeline", no),
  family("gauge", "Circular gauge", no, { kitA: partial("Circular progress displays a fraction of a range.") }),
  family("skeleton", "Skeleton placeholder", yes),
  family("badge", "Badge", yes),
  family("empty-state", "Empty state", no),
  family("line-chart", "Line and area chart", no),
  family("bar-chart", "Bar chart", no),
  family("ring-chart", "Ring chart", no),
  family("sparkline", "Sparkline", no),
  family("live-line", "Streaming line", no),
  family("card", "Card", yes),
  family("surface", "Themed surface", partial("Box supplies the container. The application sets its elevation.")),
  family("separator", "Separator", yes),
  family("glass-surface", "Floating toolbar", partial("A glass container is available. The application arranges its commands."), {
    kitA: partial("A glass surface is available. The application arranges its commands."),
  }),
  family("scroll-shadow", "Scroll edge fade", no),
  family("avatar", "Avatar", yes),
  family("text", "Typography", yes),
  family("image-viewer", "Image viewer", yes),
  family("keypad", "Numeric keypad", no),
  family("amount-field", "Currency amount entry", no),
  family("exchange-pair", "Currency exchange pair", no),
  family("passcode-lock", "Passcode lock", no),
  family("summary-list", "Summary and receipt rows", no),
  family("activity-list", "Transaction activity list", no),
  family("slide-to-confirm", "Slide to confirm", no),
  family("border-beam", "Animated border beam", no),
  family("thinking-orb", "Assistant thinking orb", no),
  family("voice-glow", "Voice level glow", no),
  family("voice-ring", "Voice level ring", no),
  family("liquid-metal", "Liquid metal surface", no),
  family("generation-loader", "Image generation reveal", no),
  family("gooey", "Gooey indicator and loader", no),
  additional("Chart components", yes, yes, no, no, true),
];

const comparedFamilies = rows.flatMap((row) => row.slug ? [row.slug] : []);
if (comparedFamilies.length !== catalog.length || new Set(comparedFamilies).size !== catalog.length) {
  throw new Error("The comparison must include each catalog family exactly once.");
}

export const comparisonGroups = [...categories, { id: "additional", title: "Additional capabilities" }].map((group) => ({
  ...group,
  rows: rows.filter((row) => row.group === group.id),
}));

export function comparisonSummary() {
  const columns = kits.map((kit) => ({
    ...kit,
    full: rows.filter((row) => row.cells[kit.id] === yes).length,
    partial: rows.filter((row) => typeof row.cells[kit.id] === "object").length,
    missing: rows.filter((row) => row.cells[kit.id] === no).length,
  }));
  return {
    total: rows.length, columns,
    text: `Compare ${comparedFamilies.length} Nitro Blocks families and ${rows.length - comparedFamilies.length} additional capabilities across four kits.`,
  };
}
