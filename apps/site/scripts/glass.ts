export const glassBehavior: Record<string, string> = {
  button:
    "Glass and prominent-glass variants wrap MaterialView; opaque token fallback when glass is off.",
  "icon-button":
    "Floating glass variant wraps MaterialView; opaque token fallback when glass is off.",
  "close-button":
    "Floating dismiss chrome wraps MaterialView; opaque token fallback when glass is off.",
  "toggle-button":
    "Floating toggle variant wraps MaterialView; opaque token fallback when glass is off.",
  "floating-action-button":
    "Floating action surface wraps MaterialView; opaque token fallback when glass is off.",
  "search-field":
    "Floating search bar surface wraps MaterialView; opaque token fallback when glass is off.",
  "segmented-control":
    "The glass prop opts into a material around the segments. Its default is false.",
  menu: "Trigger supports MaterialView; presented UIKit menus read system material directly from iOS.",
  tabs: "Floating tab strip surface wraps MaterialView; opaque token fallback when glass is off.",
  dialog:
    "Trigger supports MaterialView; presented UIKit alerts read system material directly from iOS.",
  "action-sheet":
    "Trigger supports MaterialView; presented UIKit action sheets read system material directly from iOS.",
  sheet: "Trigger and sheet handle follow ThemeProvider's material with an opaque fallback.",
  popover:
    "Passes ThemeProvider's material to its native popover host (system glass when on, opaque overlay fill when off).",
  toast: "Floating toast pill follows ThemeProvider's material with an opaque fallback.",
  card: "Glass card variant wraps MaterialView; opaque token fallback when glass is off.",
  "glass-surface":
    "Floating toolbar container (MaterialView / MaterialGroup) follows ThemeProvider's material with an opaque fallback.",
};
