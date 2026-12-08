import type { TourScript, TourStep } from "./types";

const act = (name: string, action: string, args?: unknown, seconds = 1.4): TourStep => ({
  type: "act",
  query: { name },
  action,
  args,
  seconds,
});
const press = (name: string) => act(name, "press");
const type = (name: string, sample: string): TourStep[] => [
  act(name, "focus", undefined, 0.6),
  { type: "type", sample, seconds: 2.2 },
];
const scroll = (by: number, seconds = 1.6): TourStep => ({ type: "scroll", by, seconds });
const material = (value: boolean): TourStep => ({ type: "glass", value, seconds: 1.6 });

type Interaction = { description: string; section?: string; steps: TourStep[] };
/** English capture labels match the example's English catalog and the kit's registered controls. */
export const interactions: Record<string, Interaction> = {
  button: {
    description: "Save a change and watch the busy button settle.",
    section: "States",
    steps: [press("Save"), { type: "wait", seconds: 1.6 }],
  },
  "icon-button": {
    description: "Favorite and unfavorite an item.",
    section: "States",
    steps: [press("Add to favorites"), press("Remove from favorites")],
  },
  "link-button": {
    description: "Activate the password reset link and update its counter.",
    steps: [press("Forgot password"), press("Forgot password")],
  },
  "close-button": {
    description: "Dismiss the trial banner and restore it.",
    steps: [press("Dismiss banner"), press("Dismiss banner")],
  },
  "floating-action-button": {
    description: "Start an upload from the floating action and see its completion.",
    section: "States",
    steps: [press("Upload"), { type: "wait", seconds: 1.6 }],
  },
  "pressable-feedback": {
    description: "Open the grocery note’s long-press actions and pin the note.",
    section: "Long press",
    steps: [act("Open note Grocery list", "longPress"), press("Pin note")],
  },
  "toggle-button": {
    description: "Combine italic and underline formatting.",
    steps: [act("Italic", "toggle"), act("Underline", "toggle")],
  },
  "text-field": {
    description: "Focus the email field and type a sample address.",
    steps: type("Email address", "ada@example.com"),
  },
  input: {
    description: "Type a web address into the native editor.",
    steps: type("Website", "fernway.example"),
  },
  "secure-field": {
    description: "Enter sample characters in the masked password editor.",
    steps: type("Current password", "example8"),
  },
  "text-area": {
    description: "Enter a delivery note and update the character counter.",
    steps: type("Delivery notes", "Please ring twice."),
  },
  "search-field": {
    description: "Enter a query in the search field.",
    section: "Example",
    steps: type("Search the catalog", "Lantern"),
  },
  "input-group": {
    description: "Type a workspace domain beside its fixed suffix.",
    steps: type("Workspace domain", "fernway"),
  },
  "input-otp": {
    description: "Complete the six-digit example verification code.",
    steps: type("Verification code", "7918"),
  },
  label: {
    description: "Fill in the field associated with the required label.",
    steps: type("Display name", "Ada West"),
  },
  description: {
    description: "Edit the workspace address with its associated helper text.",
    steps: type("Workspace address", "studio.example"),
  },
  "field-error": {
    description: "Show and dismiss an inline validation message.",
    steps: [press("Show message"), press("Hide message")],
  },
  "control-field": {
    description: "Use the labeled settings rows to change their native controls.",
    steps: [act("Weekly reminders", "toggle"), act("Email receipts", "toggle")],
  },
  checkbox: {
    description: "Clear and restore the archived-items checkmark.",
    steps: [act("Include archived", "toggle"), act("Include archived", "toggle")],
  },
  switch: {
    description: "Turn notifications off and back on.",
    steps: [act("Notifications", "toggle"), act("Notifications", "toggle")],
  },
  "radio-group": {
    description: "Select a different delivery cadence.",
    steps: [
      act("Delivery cadence", "select", "instant"),
      act("Delivery cadence", "select", "daily"),
    ],
  },
  "segmented-control": {
    description: "Switch between the day and month segments.",
    steps: [act("Date range", "select", "day"), act("Date range", "select", "month")],
  },
  "range-slider": {
    description: "Scroll to the value tooltip and the live and commit range sliders.",
    steps: [scroll(860)],
  },
  slider: {
    description: "Adjust the notification volume and update its committed value.",
    steps: [act("Notification volume", "setValue", 80), act("Notification volume", "setValue", 25)],
  },
  stepper: {
    description: "Increase and decrease the guest count.",
    steps: [act("Guests", "increment"), act("Guests", "decrement")],
  },
  "color-picker": {
    description: "Select two colors from the brand swatches.",
    steps: [act("Brand accent", "setColor", "#15803D"), act("Brand accent", "setColor", "#7C3AED")],
  },
  select: {
    description: "Open the priority picker and choose High.",
    steps: [act("Priority", "open"), act("Priority", "select", "high")],
  },
  "date-picker": {
    description: "Open the calendar and confirm a December date.",
    steps: [
      act("Due date", "open"),
      act("Due date", "setDate", "2026-12-22", 0.9),
      act("Due date", "confirm", undefined, 0.7),
    ],
  },
  "list-row": {
    description: "Select a text size in a grouped list.",
    section: "Controlled",
    steps: [act("Large", "select"), act("Small", "select")],
  },
  chip: {
    description: "Toggle the unread filter chip.",
    section: "Selectable and removable",
    steps: [act("Unread", "toggle"), act("Unread", "toggle")],
  },
  "tag-group": {
    description: "Change the selected topics in a multiple-choice group.",
    steps: [act("Topics", "toggle", "design"), act("Topics", "toggle", "mobile")],
  },
  menu: {
    description: "Open the draft actions menu and dismiss it.",
    steps: [act("More actions", "open"), act("Draft actions", "close")],
  },
  accordion: {
    description: "Expand and collapse the returns policy.",
    steps: [act("Returns", "expand"), act("Returns", "collapse")],
  },
  tabs: {
    description: "Switch between the activity and settings panels.",
    steps: [act("Activity", "select"), act("Settings", "select")],
  },
  dialog: {
    description: "Open the draft review dialog and cancel.",
    steps: [act("Review draft", "open"), act("Ready to save", "cancel")],
  },
  "action-sheet": {
    description: "Present and dismiss the draft action sheet.",
    steps: [act("Manage draft", "open"), act("Manage this draft", "cancel")],
  },
  sheet: {
    description: "Open a half-height native sheet, expand it to full height, then dismiss.",
    steps: [
      act("Open resizable sheet", "open"),
      { type: "expandSheet", seconds: 1.3 },
      { type: "back", seconds: 0.8 },
    ],
  },
  autocomplete: {
    description: "Type a city and see the matching suggestions grow from the field.",
    steps: [...type("City", "Zü"), { type: "wait", seconds: 1.8 }],
  },
  "navigation-drawer": {
    description: "Open the mailboxes drawer, choose Starred and watch it close.",
    section: "Example",
    steps: [act("Mailboxes", "open", undefined, 1.6), act("Mailboxes", "select", "starred", 1.6)],
  },
  tooltip: {
    description: "Show and hide the archive tooltip above its button.",
    steps: [act("Archive conversation", "open", undefined, 1.8), act("Archive conversation", "close")],
  },
  "persistent-sheet": {
    description: "Expand the places sheet over the map, collapse it to a peek, then rest at half height.",
    steps: [
      { type: "wait", seconds: 3 },
      act("Places", "expand", undefined, 4),
      act("Places", "collapse", undefined, 4),
      act("Places", "snapTo", 1, 2),
    ],
  },
  popover: {
    description: "Open and close the anchored sharing details.",
    steps: [act("Sharing details", "open"), act("Who can view", "close")],
  },
  toast: {
    description: "Show a successful operation in a floating toast.",
    steps: [press("Success"), { type: "wait", seconds: 1.9 }],
  },
  alert: {
    description: "Dismiss the storage warning and reveal the following messages.",
    steps: [act("Storage is almost full", "dismiss"), scroll(120)],
  },
  "empty-state": {
    description: "Add the first album, then return to the empty state.",
    steps: [press("Add album"), press("Remove album")],
  },
  skeleton: {
    description: "Replace a shimmering placeholder with content and reload it.",
    section: "Group",
    steps: [press("Show content"), press("Show placeholder")],
  },
  gauge: {
    description: "Animate a gauge between two measured values.",
    section: "Controlled",
    steps: [press("25"), press("80")],
  },
  progress: {
    description: "Advance a progress bar to half and then complete.",
    section: "Controlled",
    steps: [press("50%"), press("100%")],
  },
  badge: {
    description: "Read and restore a notification badge.",
    steps: [press("Read notifications"), press("Read notifications")],
  },
  avatar: {
    description: "Switch an avatar between loading and fallback initials.",
    section: "Controlled",
    steps: [press("Loading"), press("Error")],
  },
  card: {
    description: "Open the route itinerary and collapse its card.",
    section: "Example",
    steps: [press("Open route"), press("Close route")],
  },
  surface: {
    description: "Scroll through surface levels and elevated containers.",
    steps: [scroll(340), scroll(-240)],
  },
  separator: {
    description: "Scroll from inset row dividers to the vertical divider examples.",
    steps: [scroll(300), scroll(-210)],
  },
  "scroll-shadow": {
    description: "Scroll the stops list to reveal its trailing and leading fades.",
    section: "Example",
    steps: [scroll(145), scroll(-100)],
  },
  "glass-surface": {
    description: "Switch a floating toolbar between opaque material and Liquid Glass.",
    steps: [material(false), material(true)],
  },
  text: {
    description: "Scroll the native type scale into the semantic text colors.",
    steps: [scroll(340), scroll(-190)],
  },
};

/** Additional component interactions used by the mount and state-change audit. */
const sweepInteractions: Record<string, Pick<Interaction, "section" | "steps">> = {
  "bottom-action-bar": { steps: [scroll(240, 0.6), press("Add a service"), press("Toggle paying")] },
  "choice-card": { steps: [act("Plan", "select", "yearly")] },
  "range-slider": {
    steps: [press("Open filters sheet"), { type: "back", seconds: 0.8 }],
  },
  select: {
    steps: [
      act("Priority", "open"),
      { type: "scheme", value: "light", seconds: 0.65 },
      act("Priority", "select", "high"),
    ],
  },
  "date-picker": {
    steps: [
      act("Due date", "open"),
      { type: "scheme", value: "light", seconds: 0.65 },
      act("Due date", "setDate", "2026-12-22", 0.9),
      act("Due date", "confirm"),
    ],
  },
  "time-picker": { steps: [act("Start time", "open")] },
  "date-range-picker": { steps: [act("Trip dates", "open")] },
  calendar: { steps: [press("Choose dates")] },
  "swipe-actions": { section: "Controller", steps: [press("Open trailing"), press("Close")] },
  "reorderable-list": {
    steps: [act("Control Center", "moveAfter", { key: "flashlight", target: "timer" })],
  },
  grid: { steps: [scroll(480), { type: "scrollTop", seconds: 0.6 }] },
  "reorderable-grid": { steps: [press("Edit"), press("Done")] },
  "data-table": { steps: [act("Data", "select", "states"), act("Data", "select", "invoices")] },
  chat: { steps: [act("Conversation", "select", "assistant")] },
  carousel: { steps: [act("Featured trips", "next")] },
  tooltip: {
    steps: [
      act("Archive conversation", "open", undefined, 1),
      { type: "scheme", value: "light", seconds: 0.65 },
      act("Archive conversation", "close"),
    ],
  },
  timeline: { steps: [press("Mark arrived")] },
  "line-chart": { section: "Curves and morph", steps: [press("New data")] },
  "bar-chart": { steps: [press("New data")] },
  "ring-chart": { steps: [press("New data")] },
  sparkline: { steps: [press("New data")] },
  "live-line": { section: "States", steps: [act("Pause", "toggle")] },
  "image-viewer": {
    steps: [act("Trip photos", "open", 0), act("Trip photos", "next")],
  },
  keypad: { steps: [act("Numeric entry", "press", 1), act("Numeric entry", "press", 2)] },
  "amount-field": { steps: [act("Send amount", "setValue", 2500)] },
  "exchange-pair": { steps: [act("Swap currencies", "swap")] },
  "passcode-lock": { steps: [{ type: "activate", name: "2", seconds: 0.8 }] },
  "summary-list": { steps: [act("Transfer receipt", "toggle", "fees")] },
  "activity-list": { steps: [press("Send money")] },
  "slide-to-confirm": { steps: [{ type: "activate", name: "Slide to send", seconds: 1.4 }] },
  "border-beam": { section: "Controlled", steps: [press("Start"), press("Stop")] },
  "thinking-orb": { section: "States", steps: [press("Simulated")] },
  "voice-glow": { steps: [press("Simulated"), press("Process")] },
  "voice-ring": { steps: [press("Simulated"), press("Processing")] },
  "liquid-metal": { steps: [scroll(460, 0.6), press("Read state")] },
  "generation-loader": { steps: [press("Generate")] },
  gooey: { steps: [press("Next")] },
  updates: { section: "Simulation", steps: [act("Require this update", "toggle")] },
  foldables: { steps: [act("Foldables demo", "select", "tabletop")] },
};

export function sweepTour(slug: string): TourScript {
  const interaction = sweepInteractions[slug] ?? interactions[slug];
  return [
    ...(interaction?.steps ?? []),
    { type: "scheme", value: "light", seconds: 0.65 },
  ];
}

/** The first section needed to keep the interaction in the recording's viewport. */
export function sweepSection(slug: string) {
  return (sweepInteractions[slug] ?? interactions[slug])?.section;
}

export function interactionTour(slug: string) {
  const interaction = interactions[slug];
  if (!interaction) return undefined;
  return [
    { type: "marker" },
    { type: "wait", seconds: 0.9 },
    ...interaction.steps,
    { type: "wait", seconds: 1.3 },
    { type: "marker" },
  ] satisfies TourStep[];
}
