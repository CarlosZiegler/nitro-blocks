import { darkColors, lightColors, type ColorTokens } from "../src/data/tokens";

/** Every semantic color token with its light and dark value, read from the kit's tokens.ts. */
const roles: Partial<Record<keyof ColorTokens, string>> = {
  background: "Screen background behind grouped content.",
  foreground: "Primary text and icons on background and surface.",
  muted: "Secondary text: hints, descriptions, captions.",
  surface: "Content containers: cards, grouped lists, fields at rest.",
  surfaceForeground: "Text and icons on surface.",
  surfaceSecondary: "A container nested in a surface.",
  surfaceTertiary: "A third level, such as a pressed row.",
  overlay: "Floating layers above content: menus, popovers, toasts, sheets.",
  overlayForeground: "Text and icons on overlay.",
  default: "Neutral fill for secondary controls such as secondary buttons and chips.",
  defaultForeground: "Text and icons on default.",
  fieldBackground: "Editor fill.",
  fieldForeground: "Typed text.",
  fieldPlaceholder: "Placeholder text.",
  fieldBorder: "Editor outline at rest.",
  border: "Outlines of containers and quiet controls.",
  separator: "Hairlines between rows and sections.",
  focus: "Focus ring and the outline of an active field.",
  link: "Link text.",
  backdrop: "Dimming layer behind modal content.",
};

export function role(name: keyof ColorTokens): string {
  const known = roles[name];
  if (known) return known;
  const intent = name.match(/^(accent|success|warning|danger)(Foreground|Soft|SoftForeground)?$/);
  if (!intent) return "";
  const [, base, suffix] = intent;
  if (suffix === "Foreground") return `Text and icons on ${base}.`;
  if (suffix === "Soft") return `Low-emphasis ${base} fill: soft buttons, chips, alerts.`;
  if (suffix === "SoftForeground") return `Text and icons on ${base}Soft.`;
  return base === "accent"
    ? "The one brand fill: primary actions, selection, progress."
    : `The ${base} intent fill.`;
}
