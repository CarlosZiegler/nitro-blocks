/**
 * The component catalog: one entry per family, in display order. The example app builds its
 * list from it and the docs site builds its navigation and coverage table from it.
 */
export type CatalogCategory =
  | "actions"
  | "forms"
  | "selection"
  | "collections"
  | "overlays"
  | "feedback"
  | "charts"
  | "layout"
  | "media"
  | "effects";

/** Native: a registered UIKit/Android host. Composed: renderer views plus the semantics host. */
export type Implementation = "native" | "composed" | "navigation";

export interface CatalogEntry {
  slug: string;
  name: string;
  category: CatalogCategory;
  summary: string;
  implementation: Implementation;
  /** Counterparts in comparison Kit A (including its paid tier). */
  kitA: readonly string[];
  /** Counterparts in comparison Kit C (platform-native controls). */
  kitC: readonly string[];
  /** Liquid Glass where iOS 26 uses it, with an opaque fallback. */
  glass: boolean;
  /** Release that introduced this family. */
  since: "0.0" | "0.1" | "0.2" | "0.3";
}

export const categories: readonly { id: CatalogCategory; title: string }[] = [
  { id: "actions", title: "Actions" },
  { id: "forms", title: "Forms" },
  { id: "selection", title: "Selection" },
  { id: "collections", title: "Collections" },
  { id: "overlays", title: "Overlays" },
  { id: "feedback", title: "Feedback" },
  { id: "charts", title: "Charts" },
  { id: "layout", title: "Layout" },
  { id: "media", title: "Media and type" },
  { id: "effects", title: "Effects" },
];

const entry = (
  slug: string,
  name: string,
  category: CatalogCategory,
  implementation: Implementation,
  summary: string,
  kitA: readonly string[],
  kitC: readonly string[],
  glass: boolean,
  since: CatalogEntry["since"],
): CatalogEntry => ({ slug, name, category, implementation, summary, kitA, kitC, glass, since });

export const catalog: readonly CatalogEntry[] = [
  // Actions
  entry("button", "Button", "actions", "composed", "Runs a command, with pending, disabled and glass states.", ["Button"], ["Button"], true, "0.0"),
  entry("icon-button", "IconButton", "actions", "composed", "A compact action with a required spoken name.", ["Button (icon only)"], ["IconButton"], true, "0.0"),
  entry("close-button", "CloseButton", "actions", "composed", "The standard dismiss control for sheets, dialogs and banners.", ["CloseButton"], [], true, "0.1"),
  entry("link-button", "LinkButton", "actions", "composed", "Text-styled action or link that opens a URL.", ["LinkButton"], ["Link"], false, "0.1"),
  entry("toggle-button", "ToggleButton", "actions", "composed", "A pressed or unpressed action, alone or in a group.", ["ToggleButton (Pro)", "ToggleButtonGroup (Pro)"], ["ToggleButton", "Toggle"], true, "0.1"),
  entry("floating-action-button", "FloatingActionButton", "actions", "composed", "The primary floating action of a screen.", ["FAB (Pro)"], ["FloatingActionButton"], true, "0.1"),
  entry("bottom-action-bar", "BottomActionBar", "actions", "native", "A docked summary and primary action that turns to glass when content scrolls under it.", [], [], true, "0.2"),
  entry("pressable-feedback", "PressableFeedback", "actions", "composed", "Native press feedback (scale, highlight or opacity) for custom tappable content.", ["PressableFeedback"], [], false, "0.1"),
  entry("slide-to-confirm", "SlideToConfirm", "actions", "native", "A native swipe to commit with threshold feedback and accessible activation.", [], [], false, "0.2"),
  // Forms
  entry("text-field", "TextField", "forms", "native", "A labeled single-line native editor with hint and error.", ["TextField"], ["TextField", "TextInput"], false, "0.0"),
  entry("input", "Input", "forms", "native", "The bare native editor, for custom field layouts.", ["Input"], ["TextInput"], false, "0.1"),
  entry("secure-field", "SecureField", "forms", "native", "Platform password entry with autofill and fixed redaction.", ["TextField (secure)"], ["SecureField"], false, "0.0"),
  entry("text-area", "TextArea", "forms", "native", "A multiline native editor with a character counter.", ["TextArea"], ["TextField (multiline)"], false, "0.0"),
  entry("search-field", "SearchField", "forms", "native", "A search editor with clear and cancel affordances.", ["SearchField"], ["SearchBar", "DockedSearchBar"], true, "0.1"),
  entry("autocomplete", "Autocomplete", "forms", "native", "A text field with suggestions from a list or a loader, for one value or many.", ["Autocomplete (Pro)"], [], false, "0.3"),
  entry("input-group", "InputGroup", "forms", "native", "An editor with leading and trailing adornments.", ["InputGroup"], [], false, "0.1"),
  entry("input-otp", "InputOTP", "forms", "native", "One-time code entry with platform code autofill.", ["InputOTP"], [], false, "0.1"),
  entry("label", "Label", "forms", "composed", "The visible name of a field, with required and disabled states.", ["Label"], ["Label"], false, "0.1"),
  entry("description", "Description", "forms", "composed", "Helper text tied to a field.", ["Description"], [], false, "0.1"),
  entry("field-error", "FieldError", "forms", "composed", "An announced validation message tied to a field.", ["FieldError"], [], false, "0.1"),
  entry("control-field", "ControlField", "forms", "composed", "A label and description row around a switch, checkbox or stepper.", ["ControlField"], ["LabeledContent"], false, "0.1"),
  entry("keypad", "Keypad", "forms", "native", "A localized numeric keypad with repeat deletion and a biometric key.", [], [], false, "0.2"),
  entry("amount-field", "AmountField", "forms", "native", "Currency entry in integer minor units with quick amounts and limit feedback.", [], [], false, "0.2"),
  entry("exchange-pair", "ExchangePair", "forms", "composed", "Two currency amounts with a reversible quote and localized rate.", [], [], false, "0.2"),
  entry("passcode-lock", "PasscodeLock", "forms", "native", "Masked passcode entry with confirmation, lockout and app-switcher privacy.", [], [], false, "0.2"),
  // Selection
  entry("checkbox", "Checkbox", "selection", "native", "An independent on, off or mixed choice.", ["Checkbox"], ["Checkbox"], false, "0.0"),
  entry("switch", "Switch", "selection", "native", "A persistent on or off setting.", ["Switch"], ["Switch", "Toggle"], false, "0.0"),
  entry("radio-group", "RadioGroup", "selection", "native", "Exactly one visible option from a short list.", ["RadioGroup", "Radio"], ["RadioButton"], false, "0.0"),
  entry("choice-card", "ChoiceCard", "selection", "composed", "Large selectable cards for one choice or several, with price, badge and an expanding detail.", [], [], false, "0.2"),
  entry("segmented-control", "SegmentedControl", "selection", "native", "Switches between a few mutually exclusive views or modes.", ["Segment (Pro)"], ["SegmentedButton", "Picker (segmented)"], true, "0.0"),
  entry("slider", "Slider", "selection", "native", "Adjusts a bounded value, with one commit per drag.", ["Slider"], ["Slider"], false, "0.0"),
  entry("range-slider", "RangeSlider", "selection", "native", "Adjusts a bounded min/max range with two non-crossing thumbs, optional live histogram and synced fields.", [], [], false, "0.2"),
  entry("stepper", "Stepper", "selection", "native", "Increments or decrements a bounded number.", ["NumberStepper (Pro)"], ["Stepper"], false, "0.1"),
  entry("color-picker", "ColorPicker", "selection", "native", "Picks a color with the system color well or swatches.", [], ["ColorPicker"], false, "0.1"),
  entry("select", "Select", "selection", "native", "Chooses one option from a native picker.", ["Select", "WheelPicker (Pro)"], ["Picker"], false, "0.0"),
  entry("date-picker", "DatePicker", "selection", "native", "Selects a civil date with the system calendar.", ["DatePicker (Pro)"], ["DateTimePicker", "DatePicker"], false, "0.0"),
  entry("time-picker", "TimePicker", "selection", "native", "Selects a wall-clock time with the system time control: field, compact, wheels or inline.", ["TimePicker (Pro)"], ["DateTimePicker"], false, "0.2"),
  entry("date-range-picker", "DateRangePicker", "selection", "native", "Selects a start and end day in a calendar sheet or inline, with presets and night limits.", ["DateRangePicker (Pro)"], [], false, "0.2"),
  entry("calendar", "Calendar", "selection", "native", "A month calendar for single, multiple or range selection: paged, scrolling or a week strip.", ["Calendar (Pro)"], [], false, "0.2"),
  // Collections
  entry("list-row", "ListGroup", "collections", "composed", "Grouped settings rows and recyclable records.", ["ListGroup"], ["List", "ListItem", "Section", "Form"], false, "0.0"),
  entry("swipe-actions", "SwipeActions", "collections", "native", "Wraps any row with native leading/trailing swipe actions, full-swipe threshold, group coordination and destructive collapse.", [], [], false, "0.2"),
  entry("reorderable-list", "ReorderableList", "collections", "native", "A recycled list a person reorders with a handle, a long press or assistive actions.", [], [], false, "0.1"),
  entry("grid", "Grid", "collections", "native", "Recycled rows of items with columns, scroll to a key and the visible range.", [], [], false, "0.1"),
  entry("reorderable-grid", "ReorderableGrid", "collections", "native", "A grid of shortcuts with an edit mode and drag to reorder across rows.", [], [], false, "0.1"),
  entry("data-table", "DataTable", "collections", "native", "A recycled table with sorting, selection, a sticky header and column, paging and cards on narrow screens.", ["Table (Pro)"], [], false, "0.2"),
  entry("chat", "Chat", "collections", "native", "A conversation: an inverted recycled message list with streaming replies and a composer above the keyboard.", ["ChatConversation (Pro)", "ChatMessage (Pro)", "PromptInput (Pro)"], [], true, "0.2"),
  entry("chip", "Chip", "collections", "composed", "A compact token that can be selected or removed.", ["Chip"], ["Chip"], false, "0.0"),
  entry("tag-group", "TagGroup", "collections", "composed", "A set of selectable or removable tags.", ["TagGroup"], [], false, "0.1"),
  entry("menu", "Menu", "collections", "native", "Anchored actions, submenus and context menus.", ["Menu", "SubMenu"], ["Menu", "ContextMenu", "DropdownMenu"], true, "0.0"),
  entry("accordion", "Accordion", "collections", "composed", "Sections that expand and collapse in place.", ["Accordion"], ["DisclosureGroup", "Collapsible"], false, "0.1"),
  entry("tabs", "Tabs", "collections", "composed", "Switches panels within one screen.", ["Tabs"], ["TabView", "HorizontalPager"], true, "0.0"),
  entry("navigation-drawer", "NavigationDrawer", "collections", "native", "Top-level destinations in a side panel: modal on phones, beside the content on wide screens.", [], [], false, "0.3"),
  entry("carousel", "Carousel", "collections", "native", "Pages through items with snapping, peeks, loop, autoplay and a page indicator.", ["Carousel (Pro)"], ["HorizontalPager"], false, "0.3"),
  entry("summary-list", "SummaryList", "collections", "composed", "Receipt rows with totals, discounts, information and expandable groups.", [], [], false, "0.2"),
  entry("activity-list", "ActivityList", "collections", "native", "Recycled transaction rows with pinned date sections and foreign exchange amounts.", [], [], false, "0.2"),
  // Overlays
  entry("dialog", "Dialog", "overlays", "native", "System alerts and custom modal dialogs.", ["Dialog"], ["Alert", "AlertDialog"], true, "0.0"),
  entry("action-sheet", "ActionSheet", "overlays", "native", "A set of actions for the current context, with cancel.", [], ["ConfirmationDialog"], true, "0.1"),
  entry("sheet", "Sheet", "overlays", "navigation", "A secondary task in a native sheet with detents.", ["BottomSheet"], ["BottomSheet", "ModalBottomSheet"], true, "0.0"),
  entry("persistent-sheet", "PersistentSheet", "overlays", "native", "A non-modal sheet over live content with peek, half and full detents.", [], [], false, "0.2"),
  entry("popover", "Popover", "overlays", "native", "Content anchored to its trigger.", ["Popover"], ["Popover"], true, "0.1"),
  entry("tooltip", "Tooltip", "overlays", "native", "A short label for a control, shown on long press, hover or focus.", [], ["Tooltip"], false, "0.3"),
  entry("toast", "Toast", "overlays", "composed", "A brief outcome with an optional action.", ["Toast"], ["Snackbar"], true, "0.0"),
  // Feedback
  entry("alert", "Alert", "feedback", "composed", "An inline status message with an intent.", ["Alert"], [], false, "0.1"),
  entry("progress", "Progress", "feedback", "native", "Determinate bars and indeterminate spinners.", ["Spinner", "ProgressBar (Pro)"], ["ProgressView", "Progress indicators", "LoadingIndicator"], false, "0.0"),
  entry("timeline", "Timeline", "feedback", "composed", "A vertical event log or horizontal milestone tracker with a pulsing current step.", [], [], false, "0.2"),
  entry("gauge", "Gauge", "feedback", "native", "A circular gauge for a value within a range.", ["ProgressCircle (Pro)"], ["Gauge"], false, "0.1"),
  entry("skeleton", "Skeleton", "feedback", "composed", "Placeholders that keep the loaded layout, alone, grouped, or traced from the content.", ["Skeleton", "SkeletonGroup"], [], false, "0.0"),
  entry("badge", "Badge", "feedback", "composed", "A count or status attached to content.", ["Badge (Pro)"], ["Badge", "BadgedBox"], false, "0.0"),
  entry("empty-state", "EmptyState", "feedback", "composed", "Explains an empty screen and offers the next step.", ["EmptyState (Pro)"], [], false, "0.1"),
  // Charts
  entry("line-chart", "LineChart", "charts", "native", "Lines and gradient areas that draw in, with a scrub crosshair, tooltip and axes.", [], [], false, "0.2"),
  entry("bar-chart", "BarChart", "charts", "native", "Grouped or stacked bars that grow in turn, with value labels and selection.", [], [], false, "0.2"),
  entry("ring-chart", "RingChart", "charts", "native", "A donut with rounded segments, a center readout and a legend.", [], [], false, "0.2"),
  entry("sparkline", "Sparkline", "charts", "native", "A word-sized line, area or bar chart for rows and KPI cards.", [], [], false, "0.2"),
  entry("live-line", "LiveLine", "charts", "native", "A streaming line with a time window and a dot at the live tip.", ["LiveChart (Pro)"], [], false, "0.2"),
  // Layout
  entry("card", "Card", "layout", "composed", "Groups related content and actions.", ["Card"], ["Card"], true, "0.0"),
  entry("surface", "Surface", "layout", "composed", "A themed container at one of three elevations.", ["Surface"], ["Surface"], false, "0.1"),
  entry("separator", "Separator", "layout", "composed", "A hairline between content.", ["Separator"], ["Divider"], false, "0.1"),
  entry("glass-surface", "Toolbar", "layout", "composed", "Floating commands on Liquid Glass.", ["GlassView", "ThemeBackground"], ["Toolbar", "HorizontalFloatingToolbar", "ControlGroup"], true, "0.0"),
  entry("scroll-shadow", "ScrollShadow", "layout", "native", "Fades scroll content at the edges that can still scroll.", ["ScrollShadow"], [], false, "0.1"),
  // Media and type
  entry("avatar", "Avatar", "media", "composed", "A person or entity, with image and initials fallback.", ["Avatar"], [], false, "0.0"),
  entry("text", "Text", "media", "composed", "Typography on the type scale, with semantic colors.", ["Typography", "Text"], ["Text"], false, "0.1"),
  entry("image-viewer", "ImageViewer", "media", "native", "Opens thumbnails full screen with zoom, paging and swipe to dismiss.", [], [], false, "0.3"),
  // Effects
  entry("border-beam", "BorderBeam", "effects", "native", "A soft glow that travels along the border of a card, input or button.", [], [], false, "0.3"),
  entry("thinking-orb", "ThinkingOrb", "effects", "native", "An animated orb for an assistant that is idle, thinking or speaking.", [], [], false, "0.3"),
  entry("voice-glow", "VoiceGlow", "effects", "native", "A glow that rises with the voice level the app passes in.", [], [], false, "0.3"),
  entry("voice-ring", "VoiceRing", "effects", "native", "A ring of light that bends with the voice level and spins while processing.", [], [], false, "0.3"),
  entry("liquid-metal", "LiquidMetal", "effects", "native", "A slow liquid metal fill or ring for buttons and surfaces.", [], [], false, "0.3"),
  entry("generation-loader", "GenerationLoader", "effects", "native", "A churning mosaic over a blur that dissolves into the generated image.", [], [], false, "0.3"),
  entry("gooey", "Gooey", "effects", "native", "Blobs that merge: a page indicator that melts between segments, or a loader.", [], [], false, "0.3"),
];

export function findEntry(slug: string): CatalogEntry | undefined {
  return catalog.find((item) => item.slug === slug);
}
