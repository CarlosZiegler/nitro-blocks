/** When to use each overlays component, shown in the intro of its demo page. */
export const overlays: Record<string, string> = {
  dialog: "Use it when a person must read or decide before going on, such as discarding unsaved edits.",
  "action-sheet": "Use it to offer a few actions on one item, such as duplicating or deleting a draft.",
  sheet: "Use it for a short task that keeps its screen in reach, such as editing a draft's details.",
  "persistent-sheet": "Use it when the content behind stays live, such as a list of places over a map.",
  popover: "Use it to show details or a few actions next to the control that opened them.",
  tooltip: "Use it to name an icon-only control, or to explain a state in one or two lines.",
  toast: "Use it to confirm an outcome without blocking, such as a saved draft with an Undo.",
};
