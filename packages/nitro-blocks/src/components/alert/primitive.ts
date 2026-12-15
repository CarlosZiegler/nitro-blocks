import {
  actionDetails,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ChangeStatus,
} from "../../core";
import type { ThemeTokens } from "../../theme";

export type AlertIntent = "default" | "accent" | "success" | "warning" | "danger";
export type AlertVariant = "soft" | "solid" | "outline";
export type AlertSize = "md";

export type AlertState = {
  readonly open: boolean;
  readonly live: boolean;
  readonly intent: AlertIntent;
};

export interface AlertActions {
  dismiss(source?: ActionSource): ChangeStatus;
  getState(): AlertState;
}

export function shouldImpactOnAlertClose(fromTouch: boolean, status: ChangeStatus): boolean {
  return fromTouch && status === "accepted";
}

export const alertPrimitive = definePrimitive<AlertState, AlertActions>()({
  parts: ["root", "icon", "title", "description", "action", "close"],
});

export function alertSymbol(intent: AlertIntent): string {
  switch (intent) {
    case "success":
      return "checkmark.circle.fill";
    case "warning":
      return "exclamationmark.triangle.fill";
    case "danger":
      return "exclamationmark.octagon.fill";
    case "accent":
      return "sparkles";
    default:
      return "info.circle.fill";
  }
}

export function alertPalette(intent: AlertIntent, variant: AlertVariant, tokens: ThemeTokens) {
  const { colors } = tokens;
  if (intent === "default") {
    if (variant === "solid") {
      return { bg: colors.default, fg: colors.defaultForeground, border: "transparent", icon: colors.defaultForeground };
    }
    if (variant === "outline") {
      return { bg: "transparent", fg: colors.foreground, border: colors.border, icon: colors.foreground };
    }
    return { bg: colors.surfaceSecondary, fg: colors.foreground, border: "transparent", icon: colors.accent };
  }
  const fill = colors[intent];
  const onFill = colors[`${intent}Foreground`];
  const soft = colors[`${intent}Soft`];
  const onSoft = colors[`${intent}SoftForeground`];
  if (variant === "solid") return { bg: fill, fg: onFill, border: "transparent", icon: onFill };
  if (variant === "outline") return { bg: "transparent", fg: onSoft, border: fill, icon: fill };
  return { bg: soft, fg: onSoft, border: "transparent", icon: fill };
}

/** Announce once when a live alert is on screen, and again if it leaves and returns. */
export function shouldAnnounceAlert(live: boolean, open: boolean, alreadyAnnounced: boolean): boolean {
  return live && open && !alreadyAnnounced;
}

/**
 * A controlled alert paints the current `open` prop. An uncontrolled alert paints the stored value.
 * Controller reads use the same rule against the props committed for this render.
 */
export function readAlertOpen(open: boolean | undefined, stored: boolean): boolean {
  return open !== undefined ? open : stored;
}

/** Text shown when `Icon` has no SF Symbol, which is every platform except iOS. */
export function alertFallbackGlyph(symbol: string): string {
  switch (symbol) {
    case "xmark":
      return "×";
    case "checkmark.circle.fill":
      return "✓";
    case "exclamationmark.triangle.fill":
    case "exclamationmark.octagon.fill":
      return "!";
    case "sparkles":
      return "✦";
    default:
      return "i";
  }
}

/**
 * One dismiss per appearance. A closed alert refuses, `preventDefault` declines, and a controlled
 * alert waits for its owner.
 */
export function closeAlert({
  open,
  controlled,
  source,
  onClose,
  commit,
}: {
  open: boolean;
  controlled: boolean;
  source: ActionSource;
  onClose?: (details: ActionDetails) => void;
  commit: () => void;
}): ChangeStatus {
  if (!open) return "disabled";
  const details = actionDetails(source);
  onClose?.(details);
  if (details.defaultPrevented) return "refused";
  if (controlled) return "requested";
  commit();
  return "accepted";
}
