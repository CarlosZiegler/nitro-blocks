import { textStyle } from "../../theme/type-style";
import type { PartStyles, StyleContext } from "../../parts";
import type { TextVariant, ThemeTokens } from "../../theme/tokens";
import type { SurfaceMaterial } from "../pressable-feedback/press-surface";
import type { ButtonState } from "./primitive";

export type ButtonPart = "root" | "leading" | "label" | "trailing" | "busyIndicator";
export type ButtonVariant =
  | "primary"
  | "secondary"
  | "tertiary"
  | "outline"
  | "ghost"
  | "danger"
  | "danger-soft"
  | "glass"
  | "glass-prominent";
export type ButtonSize = "sm" | "md" | "lg";
export type ButtonStyles = PartStyles<ButtonPart, ButtonVariant, ButtonSize, ButtonState>;
export type ButtonStyleContext = StyleContext<ButtonVariant, ButtonSize, ButtonState>;

type Colors = ThemeTokens["colors"];
/** The fill, content color and border of a variant. Glass variants list their opaque fallback. */
export type ActionPalette = { fill: string; foreground: string; border?: string };

export function buttonPalette(colors: Colors, variant: ButtonVariant): ActionPalette {
  switch (variant) {
    case "primary":
    case "glass-prominent":
      return { fill: colors.accent, foreground: colors.accentForeground };
    case "secondary":
      return { fill: colors.accentSoft, foreground: colors.accentSoftForeground };
    case "tertiary":
    case "glass":
      return { fill: colors.default, foreground: colors.defaultForeground };
    case "outline":
      return { fill: "transparent", foreground: colors.foreground, border: colors.border };
    case "ghost":
      return { fill: "transparent", foreground: colors.foreground };
    case "danger":
      return { fill: colors.danger, foreground: colors.dangerForeground };
    case "danger-soft":
      return { fill: colors.dangerSoft, foreground: colors.dangerSoftForeground };
  }
}

/** Glass variants draw Liquid Glass; `glass-prominent` is tinted with the accent. */
export function buttonMaterial(colors: Colors, variant: ButtonVariant): SurfaceMaterial | undefined {
  if (variant !== "glass" && variant !== "glass-prominent") return undefined;
  const { fill } = buttonPalette(colors, variant);
  return {
    tint: variant === "glass-prominent" ? colors.accent : undefined,
    fallback: { background: fill },
  };
}

type Metric = { padding: number; gap: number; text: TextVariant; icon: number };

export function buttonMetrics({ spacing }: ThemeTokens, size: ButtonSize): Metric {
  if (size === "sm") {
    return { padding: spacing.md + spacing.xxs, gap: spacing.xs + spacing.xxs, text: "subheadline", icon: 15 };
  }
  if (size === "lg") {
    return { padding: spacing.xl, gap: spacing.sm + spacing.xxs, text: "headline", icon: 19 };
  }
  return { padding: spacing.lg, gap: spacing.sm, text: "callout", icon: 17 };
}

const icon = ({ tokens, variant, size }: ButtonStyleContext) => ({
  layout: { alignItems: "center", justifyContent: "center" } as const,
  text: {
    color: buttonPalette(tokens.colors, variant).foreground,
    fontSize: buttonMetrics(tokens, size).icon,
  },
});

export const buttonStyles: ButtonStyles = {
  root: ({ tokens, variant, size, state }) => {
    const height = tokens.control[size];
    const { padding, gap } = buttonMetrics(tokens, size);
    const { fill, border } = buttonPalette(tokens.colors, variant);
    return {
      layout: {
        minHeight: height,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: padding,
        gap,
        borderWidth: border ? 1 : 0,
      },
      style: {
        background: fill,
        borderColor: border,
        // A capsule, unless the theme makes pills squarer.
        cornerRadius: Math.min(tokens.radius.pill, height / 2),
        cornerCurve: "continuous",
        opacity: state.disabled ? tokens.opacity.disabled : 1,
      },
    };
  },
  label: ({ tokens, variant, size }) => {
    return {
      text: {
        ...textStyle(tokens, buttonMetrics(tokens, size).text, buttonPalette(tokens.colors, variant).foreground, "semibold"),
        numberOfLines: 1,
      },
    };
  },
  leading: icon,
  trailing: icon,
  busyIndicator: icon,
};
