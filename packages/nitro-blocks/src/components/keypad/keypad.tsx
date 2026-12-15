import { memo, useLayoutEffect, useMemo } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import { action, useAgentControl } from "../../agent";
import {
  actionDetails,
  useStableCallback,
  type ActionSource,
  type ActionStatus,
  type Controller,
} from "../../core";
import { impact } from "../../native/actions/haptics";
import { FintechKeyHost } from "../../native/fintech/hosts";
import { decimalSeparator, digitLabels, fintechLanguage } from "../../native/fintech/locale";
import { usePartStyles, type PartStyles } from "../../parts";
import { motionDuration, useTheme } from "../../theme";
import {
  isKeypadKey,
  type KeypadActions,
  type KeypadDetails,
  type KeypadKey,
  type KeypadState,
  type keypadPrimitive,
} from "./primitive";
import { keypadLabels, type KeypadLabels } from "./labels";

export type { KeypadLabels } from "./labels";

export type KeypadPart = (typeof keypadPrimitive.parts)[number];
export type KeypadStyles = PartStyles<KeypadPart, "default", "md", KeypadState>;
export interface KeypadProps extends Pick<SharedViewProps, "layout"> {
  /** Spoken name for the keypad. */
  label: string;
  /** BCP 47 locale used for digits, decimal punctuation and default key names. */
  locale?: string;
  labels?: Partial<KeypadLabels>;
  decimal?: boolean;
  biometric?: boolean;
  disabled?: boolean;
  haptics?: boolean;
  onKeyPress(key: KeypadKey, details: KeypadDetails): void;
  api?: Controller<KeypadActions>;
  agentId?: string;
  styles?: KeypadStyles;
}

const rows: readonly (readonly KeypadKey[])[] = [
  [1, 2, 3],
  [4, 5, 6],
  [7, 8, 9],
  ["decimal", 0, "backspace"],
];
const defaults: KeypadStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.xs } }),
  key: ({ tokens }) => ({
    layout: { minHeight: 48, minWidth: 48, flex: 1 },
    text: { color: tokens.colors.foreground },
  }),
};

type CellProps = {
  keyValue: KeypadKey;
  name: string;
  glyph: string;
  style: ReturnType<typeof usePartStyles<KeypadPart, "default", "md", KeypadState>>["style"];
  disabled: boolean;
  press(key: KeypadKey, source: ActionSource, repeat: boolean, fromTouch: boolean): ActionStatus;
};

const Cell = memo(function Cell({ keyValue, name, glyph, style, disabled, press }: CellProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const base = style("key");
  const part = typeof keyValue === "number" ? base : style(keyValue);
  const onKey = useStableCallback((repeat: boolean, touch: boolean) => {
    press(keyValue, "user", repeat, touch);
  });
  return (
    <FintechKeyHost
      label={name}
      glyph={glyph}
      disabled={disabled}
      repeats={keyValue === "backspace"}
      layout={{ ...base.layout, ...part.layout }}
      style={{ opacity: disabled ? tokens.opacity.disabled : 1, ...base.style, ...part.style }}
      foreground={part.text?.color ?? base.text?.color ?? tokens.colors.foreground}
      background={tokens.colors.default}
      reducedMotion={theme.reducedMotion}
      pressedScale={tokens.motion.pressedScale}
      pressIn={motionDuration(theme, "pressIn")}
      release={motionDuration(theme, "stateChange")}
      onKey={onKey}
    />
  );
});

function Root({
  locale = "en",
  decimal = false,
  biometric = false,
  disabled = false,
  haptics = true,
  labels: customLabels,
  ...props
}: KeypadProps) {
  const { tokens } = useTheme();
  const state = useMemo(() => ({ disabled, decimal, biometric }), [disabled, decimal, biometric]);
  const { style } = usePartStyles(tokens, "default", "md", state, defaults, props.styles);
  const localized = useMemo(
    () => ({
      labels: { ...keypadLabels[fintechLanguage(locale)], ...customLabels },
      digits: digitLabels(locale),
      separator: decimalSeparator(locale),
    }),
    [locale, customLabels],
  );

  const press = useStableCallback(
    (key: KeypadKey, source: ActionSource, repeat: boolean, fromTouch: boolean): ActionStatus => {
      if (disabled) return "disabled";
      if (
        !isKeypadKey(key) ||
        (key === "decimal" && !decimal) ||
        (key === "biometric" && (!biometric || source !== "user"))
      ) {
        return "unavailable";
      }
      const details = actionDetails(source);
      props.onKeyPress(
        key,
        Object.assign(details, {
          fromTouch,
          reason: repeat ? ("repeat" as const) : ("press" as const),
        }),
      );
      if (details.defaultPrevented) return "refused";
      if (haptics && fromTouch && !repeat) impact("light");
      return "accepted";
    },
  );
  const actions = useMemo<KeypadActions>(
    () => ({
      press: (key, source = "api") => press(key, source, false, false),
    }),
    [press],
  );
  useLayoutEffect(() => props.api?.attach(actions), [props.api, actions]);
  const agentActions = useMemo(
    () => ({
      press: action(
        (key): key is KeypadKey =>
          isKeypadKey(key) && key !== "biometric" && (decimal || key !== "decimal"),
        actions.press,
      ),
    }),
    [actions, decimal],
  );
  useAgentControl(props.agentId, {
    component: "Keypad",
    role: "group",
    name: props.label,
    state: { disabled },
    actions: agentActions,
  });

  const root = style("root");
  return (
    <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
      {rows.map((row) => (
        <View key={row[0]} layout={{ flexDirection: "row", gap: tokens.spacing.xs }}>
          {row.map((slot) => {
            const key = slot === "decimal" && !decimal ? (biometric ? "biometric" : null) : slot;
            if (key === null) return <View key={slot} layout={{ flex: 1, minWidth: 48 }} />;
            const name = typeof key === "number" ? localized.digits[key] : localized.labels[key];
            const glyph =
              typeof key === "number"
                ? name
                : key === "decimal"
                  ? localized.separator
                  : key === "backspace"
                    ? "⌫"
                    : "◎";
            return (
              <Cell
                key={slot}
                keyValue={key}
                name={name}
                glyph={glyph}
                disabled={disabled}
                style={style}
                press={press}
              />
            );
          })}
        </View>
      ))}
      {decimal && biometric && (
        <View layout={{ alignItems: "center" }}>
          <Cell
            keyValue="biometric"
            name={localized.labels.biometric}
            glyph="◎"
            disabled={disabled}
            style={style}
            press={press}
          />
        </View>
      )}
    </View>
  );
}

export const Keypad = { Root };
