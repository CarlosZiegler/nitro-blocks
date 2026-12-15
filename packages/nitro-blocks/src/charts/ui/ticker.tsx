/**
 * Numbers that roll: each digit is a column of 0–9 behind a clip, and a change slides the column
 * to the new digit as one native animation per column. Readouts, tooltips and the ring's center
 * use it; reduced motion swaps the text at once. The text stays one accessible string.
 */
import { memo, useLayoutEffect, useRef } from "react";
import { Text, View, type ViewRef } from "nitro-ui-renderer";
import { motionCurve, useTheme } from "../../theme";
import type { NativePartStyle } from "../../parts";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

type TextProps = NonNullable<NativePartStyle["text"]>;

/** The line height a column needs for this text style. */
export function tickerLineHeight(text: TextProps): number {
  const size = typeof text.fontSize === "number" ? text.fontSize : 17;
  return Math.ceil(size * 1.25);
}

const Column = memo(function Column({
  digit,
  height,
  text,
  still,
  from,
}: {
  digit: number;
  height: number;
  text: TextProps;
  still: boolean;
  /** The digit the column starts on when it first appears. */
  from: number;
}) {
  const ref = useRef<ViewRef | null>(null);
  const shown = useRef<number | null>(null);
  const { tokens } = useTheme();
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view) return;
    const target = -digit * height;
    if (shown.current === null) {
      shown.current = from;
      view.setTranslation(0, -from * height, 0);
    }
    if (still || shown.current === digit) {
      view.setTranslation(0, target, 0);
      shown.current = digit;
      return;
    }
    shown.current = digit;
    const animator = view.animate(tokens.motion.duration.valueChange, motionCurve(tokens.motion.easing.change), () =>
      view.setTranslation(0, target, 0),
    );
    animator.startAnimation();
    // Without finishing: a stopped-but-unfinished animator may not be released (UIKit throws).
    return () => animator.stopAnimation(true);
  }, [digit, height, still, from, tokens]);
  return (
    <View layout={{ height, overflow: "hidden" }}>
      <View ref={ref}>
        {DIGITS.map((character) => (
          <View key={character} layout={{ height, justifyContent: "center" }}>
            <Text {...text}>{character}</Text>
          </View>
        ))}
      </View>
    </View>
  );
});

/**
 * `value` as rolling digits. Other characters (signs, separators, currency) sit still. Columns are
 * keyed from the right, so `9.99` → `10.01` rolls the digits that changed and adds a column.
 * `rollIn` starts every digit at 0 on first appearance, the way a counter does.
 */
export const NumberTicker = memo(function NumberTicker({
  value,
  text,
  rollIn = false,
}: {
  value: string;
  text: TextProps;
  rollIn?: boolean;
}) {
  const { reducedMotion } = useTheme();
  const height = tickerLineHeight(text);
  const characters = [...value];
  return (
    <View layout={{ flexDirection: "row", alignItems: "center", height }}>
      {characters.map((character, index) => {
        const key = `c${characters.length - index}`;
        const digit = character.charCodeAt(0) - 48;
        if (digit >= 0 && digit <= 9) {
          return <Column key={key} digit={digit} height={height} text={text} still={reducedMotion} from={rollIn ? 0 : digit} />;
        }
        return (
          <View key={key} layout={{ height, justifyContent: "center" }}>
            <Text {...text}>{character}</Text>
          </View>
        );
      })}
    </View>
  );
});
