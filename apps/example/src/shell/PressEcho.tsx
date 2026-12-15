import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { Icon } from "nitro-blocks/icon";
import { announce, Semantics } from "nitro-blocks/semantics";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { CONTROL_BAR_HEIGHT } from "./ControlBar";
import { useKeyboardCover } from "./keyboard";

const strings = defineStrings({
  en: { pressed: "{label} pressed" },
});

/** How long the capsule stays after the last press. */
const VISIBLE_MS = 1600;

type Echo = (label: string) => void;
const EchoContext = createContext<Echo>(() => {});

/**
 * Example presses that have no effect of their own (a variant, a size, a placeholder action) show
 * a short capsule above the control bar, so every press visibly lands wherever the page is
 * scrolled. VoiceOver hears the same text once: repeating a press while its capsule shows stays
 * quiet, so a burst of taps doesn't queue a burst of announcements.
 */
export function PressEchoProvider({ children }: { children: ReactNode }) {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardCover();
  const [message, setMessage] = useState<{ text: string; id: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const announced = useRef<string | null>(null);
  const echo = useCallback<Echo>(
    (label) => {
      const text = format(t.pressed, { label });
      setMessage((current) => ({ text, id: (current?.id ?? 0) + 1 }));
      if (announced.current !== text) {
        announced.current = text;
        announce(text);
      }
      if (timer.current !== undefined) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        announced.current = null;
        setMessage(null);
      }, VISIBLE_MS);
    },
    [t.pressed],
  );
  useEffect(
    () => () => {
      if (timer.current !== undefined) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <EchoContext.Provider value={echo}>
      {children}
      {message ? (
        <View
          isUserInteractionEnabled={false}
          layout={{
            position: "absolute",
            left: 0,
            right: 0,
            // Above the control bar, or above the keyboard while the bar steps aside.
            bottom:
              keyboard > 0
                ? keyboard + tokens.spacing.sm
                : insets.bottom + tokens.spacing.sm + CONTROL_BAR_HEIGHT + tokens.spacing.sm,
            paddingHorizontal: tokens.spacing.gutter,
            alignItems: "center",
          }}
        >
          <Semantics accessibilityHidden>
            <View
              layout={{
                flexDirection: "row",
                alignItems: "center",
                gap: tokens.spacing.xs,
                paddingHorizontal: tokens.spacing.md,
                paddingVertical: tokens.spacing.xs,
                // Grows with Dynamic Type and long labels instead of clipping them.
                minHeight: 32,
                maxWidth: "100%",
              }}
              style={{ background: tokens.colors.foreground, cornerRadius: 16, opacity: 0.92 }}
            >
              <Icon symbol="hand.tap.fill" size={13} color={tokens.colors.background} />
              <Text
                {...textStyle(tokens, "footnote", tokens.colors.background)}
                fontWeight="semibold"
                layout={{ flexShrink: 1 }}
              >
                {message.text}
              </Text>
            </View>
          </Semantics>
        </View>
      ) : null}
    </EchoContext.Provider>
  );
}

/** `echo("Primary")` returns a press handler that shows "Primary pressed". */
export function usePressEcho() {
  const echo = useContext(EchoContext);
  return useMemo(() => (label: string) => () => echo(label), [echo]);
}
