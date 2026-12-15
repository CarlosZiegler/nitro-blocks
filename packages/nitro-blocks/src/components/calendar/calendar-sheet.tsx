import { createContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { processColor, View, useRootContext, useSafeAreaInsets } from "nitro-ui-renderer";
import { Platform } from "nitro-ui-core";
import type { View as HybridView } from "nitro-ui-renderer/hybrids";
import { AgentPresentation } from "../../agent";
import { useStableCallback } from "../../core";
import { useTheme } from "../../theme";
import { CalendarSheetHost } from "./native-calendar";

/** The color behind a calendar, so the pinned weekday row matches a sheet's surface. */
export const CalendarSurface = createContext<string | undefined>(undefined);

export type CalendarSheetProps = {
  open: boolean;
  /** The sheet's spoken name, e.g. "Choose dates". */
  label: string;
  /** The person swiped the sheet away, tapped the backdrop or pressed Escape. */
  onDismiss?: () => void;
  /** Swipe down, the backdrop and Escape dismiss the sheet. Default `true`. */
  dismissible?: boolean;
  /** Share of the screen height the sheet takes, up to 1. Default 0.9. */
  heightFraction?: number;
  /** Focus returns to this view after the sheet closes. */
  returnFocus?: HybridView;
  children?: ReactNode;
};

/**
 * Presents its children in a native bottom sheet: a `UISheetPresentationController` on iOS, a
 * Material bottom sheet on Android. Controls inside register in the agent's top presentation.
 */
export function CalendarSheet({
  open,
  label,
  onDismiss,
  dismissible = true,
  heightFraction = 0.9,
  returnFocus,
  children,
}: CalendarSheetProps) {
  const { tokens, scheme, reducedMotion } = useTheme();
  const viewport = useRootContext();
  const insets = useSafeAreaInsets();
  const { read, subscribe } = useMemo(() => ({
    read: () => {
      const frame = viewport.view.getFrame();
      return `${frame.width}x${frame.height}`;
    },
    subscribe: (update: () => void) => viewport.addOnSizeChangedListener(update).remove,
  }), [viewport]);
  const size = useSyncExternalStore(subscribe, read);
  const [width, height] = size.split("x").map(Number) as [number, number];
  const sheetHeight = Math.max(0, Math.round(height * Math.min(Math.max(heightFraction, 0.3), 1)));
  const dismiss = useStableCallback(() => onDismiss?.());
  return (
    <AgentPresentation active={open}>
      <CalendarSheetHost
        open={open}
        label={label}
        dark={scheme === "dark"}
        animatePresentation={!reducedMotion}
        dismissible={dismissible}
        grabber
        sheetColor={processColor(tokens.colors.overlay) as number}
        backdropColor={processColor(tokens.colors.backdrop) as number}
        sheetCornerRadius={tokens.radius.sheet}
        returnFocus={returnFocus}
        onDismiss={dismiss}
        layout={{ position: "absolute", width, height: sheetHeight }}
      >
        {open && (
          <View
            layout={{
              flex: 1,
              paddingTop: tokens.spacing.xl,
              paddingHorizontal: tokens.spacing.gutter,
              // iOS adds the bottom safe area below a sheet's detent itself.
              paddingBottom: Platform.OS === "ios" ? tokens.spacing.lg : Math.max(insets.bottom, tokens.spacing.lg),
              gap: tokens.spacing.md,
            }}
          >
            <CalendarSurface.Provider value={tokens.colors.overlay}>{children}</CalendarSurface.Provider>
          </View>
        )}
      </CalendarSheetHost>
    </AgentPresentation>
  );
}
