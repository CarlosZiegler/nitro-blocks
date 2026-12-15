import type { TourScript, TourStep } from "./types";

/**
 * Opens a family page, drifts down it while the caption reads, runs optional extra steps and
 * returns to the catalog. Every hold is a slow scroll, so the recording never sits still for
 * longer than about a second.
 */
function visit(
  slug: string,
  caption: string,
  options: {
    chapter?: string;
    /** Points to scroll while the page is on screen. */
    drift?: number;
    /** Seconds the drift takes. */
    seconds?: number;
    extra?: TourStep[];
  } = {},
): TourStep[] {
  const steps: TourStep[] = [
    { type: "open", slug, seconds: 0.9, caption, chapter: options.chapter },
    { type: "scroll", by: options.drift ?? 140, seconds: options.seconds ?? 2 },
  ];
  if (options.extra) steps.push(...options.extra);
  steps.push({ type: "back", seconds: 0.8 });
  return steps;
}

/** Shows an overlay through the agent registry, then dismisses it. */
function overlay(name: string, open: string, close: string, seconds = 1.1): TourStep[] {
  return [
    { type: "act", query: { name }, action: open, seconds },
    { type: "act", query: { name }, action: close, seconds: 0.8 },
  ];
}

const catalog: TourScript = [
  { type: "marker" },
  {
    type: "scroll",
    by: 120,
    seconds: 1.4,
    chapter: "Nitro Blocks",
    caption: "62 native-first components for NitroUI",
  },
  {
    type: "scroll",
    by: 2300,
    seconds: 5.6,
    caption: "Actions, forms, selection, collections, overlays, feedback, layout",
  },
  { type: "scrollTop", seconds: 1.2 },
  ...visit("button", "Button: intent variants, sizes and native press feedback", {
    chapter: "Actions",
    drift: 460,
    seconds: 3,
  }),
  ...visit("toggle-button", "ToggleButton: pressed state, single or multiple selection", {
    drift: 220,
  }),
  ...visit("text-field", "TextField: a native editor with label, hint and error", {
    chapter: "Forms",
  }),
  ...visit("search-field", "SearchField: search, clear and cancel", {
    drift: 200,
  }),
  ...visit("input-otp", "InputOTP: one-time codes with platform autofill"),
  ...visit("switch", "Switch, Checkbox, Slider: real UIKit controls", {
    chapter: "Selection",
    seconds: 1.2,
    extra: [
      { type: "act", query: { role: "switch" }, action: "toggle", seconds: 1 },
      { type: "scroll", by: 120, seconds: 1 },
    ],
  }),
  ...visit("segmented-control", "SegmentedControl, with a glass variant over media", {
    drift: 300,
    seconds: 2.4,
  }),
  ...visit("stepper", "Stepper: native UIStepper with a formatted value"),
  ...visit("tabs", "Tabs: pill, underline and glass, with a native indicator", {
    chapter: "Collections",
    seconds: 1.2,
    extra: [
      { type: "act", query: { name: "Activity" }, action: "select", seconds: 1.1 },
      { type: "scroll", by: 140, seconds: 1.2 },
    ],
  }),
  ...visit("accordion", "Accordion: sections that open natively", {
    seconds: 1.2,
    extra: [
      { type: "act", query: { name: "Returns" }, action: "toggle", seconds: 1.1 },
      { type: "scroll", by: 120, seconds: 1.2 },
    ],
  }),
  ...visit("list-row", "ListGroup: inset-grouped rows with icon tiles", {
    drift: 320,
    seconds: 2.4,
  }),
  ...visit("dialog", "Dialog: system alerts and custom dialogs", {
    chapter: "Overlays",
    drift: 110,
    seconds: 0.7,
    extra: overlay("Show alert", "open", "cancel"),
  }),
  ...visit("popover", "Popover: content anchored to its trigger", {
    drift: 110,
    seconds: 0.7,
    extra: overlay("Sharing details", "open", "close"),
  }),
  ...visit("toast", "Toast: themed intents on Liquid Glass", {
    drift: 110,
    seconds: 0.7,
    extra: [
      { type: "act", query: { name: "Success" }, action: "press", seconds: 0.9 },
      { type: "scroll", by: 160, seconds: 1.4 },
    ],
  }),
  ...visit("alert", "Alert: inline status with intents and actions", {
    chapter: "Feedback",
    drift: 260,
    seconds: 2.2,
  }),
  ...visit("progress", "Progress and Skeleton for loading states"),
  ...visit("gauge", "Gauge: a value ring drawn natively"),
  ...visit("card", "Card and Surface with intent variants and glass", {
    chapter: "Layout",
    drift: 380,
    seconds: 2.8,
  }),
  ...visit("glass-surface", "Toolbar: Liquid Glass capsules that merge", { drift: 220 }),
  {
    type: "scheme",
    value: "dark",
    seconds: 1,
    chapter: "Dark mode",
    caption: "Every token has a dark value",
  },
  ...visit("button", "Dark mode, same components", { drift: 460, seconds: 2.6 }),
  ...visit("gauge", "Colors keep their contrast in dark mode", { drift: 160, seconds: 1.6 }),
  {
    type: "open",
    slug: "glass-surface",
    seconds: 0.9,
    chapter: "Liquid Glass",
    caption: "Liquid Glass on iOS 26",
  },
  { type: "scroll", by: 80, seconds: 1 },
  { type: "glass", value: false, seconds: 1.3, caption: "Glass off: the opaque fallback" },
  { type: "glass", value: true, seconds: 1.3, caption: "Glass on again, same layout" },
  { type: "scroll", by: 120, seconds: 1.2 },
  { type: "back", seconds: 0.8 },
  {
    type: "tab",
    name: "Theme",
    seconds: 1,
    chapter: "Theme",
    caption: "Slate tokens: color, radius, spacing, type, motion",
  },
  { type: "scroll", by: 1100, seconds: 4 },
  { type: "scheme", value: "light", seconds: 1.2 },
  { type: "marker" },
];

const glass: TourScript = [
  { type: "marker" },
  {
    type: "open",
    slug: "glass-surface",
    seconds: 0.9,
    caption: "Liquid Glass toolbars over media",
  },
  { type: "scroll", by: 80, seconds: 1 },
  { type: "glass", value: false, seconds: 1.3, caption: "Glass off: the opaque fallback" },
  { type: "glass", value: true, seconds: 1.3, caption: "Glass on" },
  { type: "scroll", by: 160, seconds: 1.4 },
  { type: "back", seconds: 0.8 },
  { type: "open", slug: "segmented-control", seconds: 0.9, caption: "Segmented control on glass" },
  { type: "scroll", by: 320, seconds: 2.4 },
  { type: "back", seconds: 0.8 },
  { type: "open", slug: "button", seconds: 0.9, caption: "Glass buttons, tinted when prominent" },
  { type: "scroll", by: 460, seconds: 2.8 },
  { type: "marker" },
];

const theme: TourScript = [
  { type: "marker" },
  { type: "open", slug: "card", seconds: 0.9, caption: "Light" },
  { type: "scroll", by: 120, seconds: 1.2 },
  { type: "scheme", value: "dark", seconds: 1.2, caption: "Dark" },
  { type: "scroll", by: 120, seconds: 1.2 },
  { type: "scheme", value: "light", seconds: 1.2, caption: "Light" },
  { type: "back", seconds: 0.8 },
  {
    type: "tab",
    name: "Theme",
    seconds: 1,
    caption: "Tokens for color, radius, spacing, type and motion",
  },
  { type: "scroll", by: 900, seconds: 3.4 },
  { type: "scheme", value: "dark", seconds: 1.2 },
  { type: "marker" },
];

const controls: TourScript = [
  { type: "marker" },
  {
    type: "open",
    slug: "switch",
    seconds: 0.9,
    caption: "Agents drive the same controllers as touch",
  },
  { type: "act", query: { role: "switch" }, action: "toggle", seconds: 0.8 },
  { type: "scroll", by: 70, seconds: 0.9 },
  { type: "act", query: { role: "switch" }, action: "toggle", seconds: 0.8 },
  { type: "scroll", by: 90, seconds: 0.9 },
  { type: "back", seconds: 0.8 },
  { type: "open", slug: "slider", seconds: 0.9, caption: "Slider: one commit per drag" },
  { type: "act", query: { role: "slider" }, action: "setValue", args: 80, seconds: 0.8 },
  { type: "scroll", by: 70, seconds: 0.9 },
  { type: "act", query: { role: "slider" }, action: "setValue", args: 30, seconds: 0.8 },
  { type: "scroll", by: 90, seconds: 0.9 },
  { type: "back", seconds: 0.8 },
  { type: "open", slug: "tabs", seconds: 0.9, caption: "Tabs with a native indicator" },
  { type: "act", query: { name: "Activity" }, action: "select", seconds: 1.1 },
  { type: "act", query: { name: "Settings" }, action: "select", seconds: 1.1 },
  { type: "scroll", by: 160, seconds: 1.2 },
  { type: "marker" },
];

const overlays: TourScript = [
  { type: "marker" },
  { type: "open", slug: "dialog", seconds: 0.9, caption: "System alerts" },
  ...overlay("Show alert", "open", "cancel"),
  { type: "back", seconds: 0.8 },
  { type: "open", slug: "popover", seconds: 0.9, caption: "Anchored popovers" },
  ...overlay("Sharing details", "open", "close"),
  { type: "back", seconds: 0.8 },
  { type: "open", slug: "action-sheet", seconds: 0.9, caption: "Action sheets" },
  ...overlay("Manage draft", "open", "cancel"),
  { type: "back", seconds: 0.8 },
  { type: "open", slug: "toast", seconds: 0.9, caption: "Toasts on Liquid Glass" },
  { type: "act", query: { name: "Success" }, action: "press", seconds: 0.9 },
  { type: "scroll", by: 160, seconds: 1.4 },
  { type: "marker" },
];

const fernway: TourScript = [
  { type: "marker" },
  { type: "wait", seconds: 2 },
  { type: "scroll", by: 525, seconds: 2.2 },
  { type: "wait", seconds: 1.4 },
  { type: "scrollTop", seconds: 1.4 },
  { type: "act", query: { name: "Analytics" }, action: "press", seconds: 3 },
  { type: "scroll", by: 370, seconds: 1.5 },
  { type: "act", query: { name: "Transactions" }, action: "press", seconds: 2.5 },
  { type: "act", query: { name: "Filter currencies" }, action: "press", seconds: 2 },
  { type: "act", query: { name: "GBP" }, action: "toggle", seconds: 1 },
  { type: "act", query: { name: "Show transactions" }, action: "press", seconds: 1.6 },
  { type: "scroll", by: 220, seconds: 1.2 },
  { type: "back", seconds: 1 },
  { type: "act", query: { name: "Payments", role: "tab" }, action: "select", seconds: 1.2 },
  { type: "act", query: { name: "Move money" }, action: "press", seconds: 1.6 },
  { type: "act", query: { name: "2" }, action: "press", seconds: 0.6 },
  { type: "act", query: { name: "5" }, action: "press", seconds: 0.7 },
  { type: "act", query: { name: "0" }, action: "press", seconds: 1.3 },
  { type: "act", query: { name: "Repeat monthly" }, action: "toggle", seconds: 1 },
  { type: "back", seconds: 1 },
  { type: "act", query: { name: "Cards", role: "tab" }, action: "select", seconds: 2.2 },
  { type: "act", query: { name: "Freeze card" }, action: "toggle", seconds: 1.4 },
  { type: "act", query: { name: "Card details" }, action: "press", seconds: 1.8 },
  { type: "act", query: { name: "Done" }, action: "press", seconds: 1 },
  { type: "marker" },
];

/**
 * Run with `-exampleRoute dialog`: the custom dialog's overlay fading in step with the panel, a close
 * that interrupts the entrance, a reopen that interrupts the exit, then the blur overlay.
 */
const dialogOverlay: TourScript = [
  { type: "marker" },
  { type: "wait", seconds: 0.9 },
  { type: "act", query: { name: "Review draft" }, action: "open", seconds: 1.2 },
  { type: "act", query: { name: "Ready to save" }, action: "cancel", seconds: 1.2 },
  { type: "act", query: { name: "Review draft" }, action: "open", seconds: 0.12 },
  { type: "act", query: { name: "Ready to save" }, action: "cancel", seconds: 1.2 },
  { type: "act", query: { name: "Review draft" }, action: "open", seconds: 1.2 },
  { type: "act", query: { name: "Ready to save" }, action: "cancel", seconds: 0.08 },
  { type: "act", query: { name: "Review draft" }, action: "open", seconds: 1.2 },
  { type: "act", query: { name: "Ready to save" }, action: "cancel", seconds: 1 },
  { type: "act", query: { name: "Overlay style" }, action: "select", args: "blur", seconds: 0.6 },
  { type: "act", query: { name: "Open with this overlay" }, action: "open", seconds: 1.4 },
  { type: "act", query: { name: "Ready to save" }, action: "cancel", seconds: 1.2 },
  { type: "marker" },
];

/** Run without a route: open the Dialog demo, then leave it while the dialog is still fading out. */
const dialogUnmount: TourScript = [
  { type: "wait", seconds: 0.9 },
  { type: "open", slug: "dialog", seconds: 1.2 },
  { type: "act", query: { name: "Review draft" }, action: "open", seconds: 1 },
  { type: "act", query: { name: "Ready to save" }, action: "cancel", seconds: 0.05 },
  { type: "back", seconds: 1 },
];

/** Recording scripts, selected with `-exampleTour <name>`. */
export const tours: Record<string, TourScript> = {
  "preview-amount": ["2", "5", "0"].map((name) => ({
    type: "act",
    query: { name },
    action: "press",
    seconds: 0.25,
  })),
  "preview-filters": [
    { type: "act", query: { name: "Filter currencies" }, action: "press", seconds: 0.7 },
  ],
  "preview-card": [
    {
      type: "act",
      query: { role: "radiogroup", name: "Cards" },
      action: "select",
      args: "1",
      seconds: 0.5,
    },
  ],
  "preview-effects": [
    { type: "wait", seconds: 1.5 },
    { type: "act", query: { role: "button", name: "Speaking" }, action: "press", seconds: 2.2 },
    { type: "act", query: { role: "button", name: "Thinking" }, action: "press", seconds: 1.8 },
  ],
  "preview-ota": [
    { type: "wait", seconds: 0.6 },
    { type: "act", query: { name: "Updates" }, action: "download", seconds: 3.4 },
    { type: "wait", seconds: 2.2 },
  ],
  catalog,
  glass,
  theme,
  controls,
  overlays,
  "dialog-overlay": dialogOverlay,
  "dialog-unmount": dialogUnmount,
  fernway,
};
