import { useMemo, type ReactNode } from "react";
import type { SharedViewProps } from "nitro-ui-renderer";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver } from "../../parts";
import { useTheme } from "../../theme";
import { PressSurface } from "./press-surface";
import type { PressableHandler, PressFeedback } from "./primitive";
import {
  pressableFeedbackStyles,
  type PressableFeedbackPart,
  type PressableFeedbackStyles,
} from "./styles";
import { usePressableControl, type PressableControl } from "./use-pressable";

type LongPress =
  | {
      onLongPress: PressableHandler;
      /** The assistive action name for the long press, e.g. "Show options". */
      longPressLabel: string;
      /** Seconds a touch stays down before the long press (iOS). Defaults to 0.5. */
      longPressDuration?: number;
    }
  | { onLongPress?: undefined; longPressLabel?: undefined; longPressDuration?: undefined };

export type PressableFeedbackProps = Pick<SharedViewProps, "layout"> &
  Omit<PressableControl, "onLongPress"> &
  LongPress & {
    hint?: string;
    /** How the content answers the finger. Defaults to `scale`. */
    feedback?: PressFeedback;
    styles?: PressableFeedbackStyles;
    /** Decorative content. Its text is not read separately; `label` names the whole control. */
    children: ReactNode;
  };

const parts = createParts<PressableFeedbackPart, { style: PartStyleResolver<PressableFeedbackPart> }>(
  "PressableFeedback",
);

export function usePressableFeedbackPart(
  props: PartProps<PressableFeedbackPart>,
  defaultPart: PressableFeedbackPart,
) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  feedback = "scale",
  hint,
  longPressLabel,
  longPressDuration,
  styles,
  layout,
  children,
  ...control
}: PressableFeedbackProps) {
  const { tokens } = useTheme();
  const { state, onNativePress, onNativeLongPress } = usePressableControl(control);
  const { style } = usePartStyles(tokens, feedback, "content", state, pressableFeedbackStyles, styles, "pressableFeedback");
  const instance = useMemo(() => ({ style }), [style]);
  const root = style("root");
  const highlight = style("highlight");
  const { surface, opacity } = useMemo(() => {
    const { opacity, ...rest } = root.style ?? {};
    return { surface: { layout: root.layout, style: rest }, opacity };
  }, [root]);

  return (
    <parts.Provider instance={instance}>
      <PressSurface
        role={control.role ?? "button"}
        label={control.label}
        hint={hint}
        disabled={state.disabled}
        feedback={feedback}
        surface={surface}
        highlight={highlight}
        opacity={opacity}
        layout={layout}
        longPressLabel={longPressLabel}
        longPressDuration={longPressDuration}
        onPress={onNativePress}
        onLongPress={onNativeLongPress}
      >
        {children}
      </PressSurface>
    </parts.Provider>
  );
}

export const PressableFeedback = { Root };
