import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { action, useAgentControl } from "../../agent";
import {
  actionDetails,
  useSettleChange,
  useStableCallback,
  type ActionDetails,
  type ActionSource,
  type ChangeStatus,
  type Controller,
} from "../../core";
import { MoneyDisplayHost } from "../../native/fintech/hosts";
import { fintechLanguage } from "../../native/fintech/locale";
import { Semantics } from "../../native/semantics";
import { usePartStyles, type PartStyles } from "../../parts";
import { motionDuration, textStyle, useTheme } from "../../theme";
import { Button } from "../button";
import { Keypad, type KeypadKey, type KeypadLabels } from "../keypad";
import {
  currencyFractionDigits,
  draftFromMinor,
  formatMoney,
  formatMoneyParts,
  isMinorAmount,
  type AmountDraft,
} from "./money";
import { amountFieldLabels } from "./labels";
import {
  editAmount,
  amountEditMaximum,
  type amountFieldPrimitive,
  type AmountFieldActions,
  type AmountFieldState,
} from "./primitive";

export type AmountFieldPart = (typeof amountFieldPrimitive.parts)[number];
export type AmountFieldStyles = PartStyles<AmountFieldPart, "default", "md", AmountFieldState>;
export type AmountFieldDetails = ActionDetails & {
  readonly reason: "key" | "preset" | "set-value";
};
export interface AmountFieldProps extends Pick<SharedViewProps, "layout"> {
  /** Localized name for the amount display. */
  label: string;
  /** ISO 4217 currency code. */
  currency: string;
  locale?: string;
  /** Controlled amount in integer minor units. */
  value?: number;
  defaultValue?: number;
  /** Values above this amount remain editable and display a danger state. */
  limit?: number;
  /** Hard upper bound in minor units for keypad, preset and controller edits. */
  max?: number;
  /** Maximum number of digits before the decimal separator for edits. */
  maxDigits?: number;
  overLimitLabel?: string;
  keypadLabel?: string;
  keypadLabels?: Partial<KeypadLabels>;
  showKeypad?: boolean;
  quickAmounts?: readonly number[];
  disabled?: boolean;
  onValueChange?(value: number, details: AmountFieldDetails): void;
  api?: Controller<AmountFieldActions>;
  agentId?: string;
  styles?: AmountFieldStyles;
}

const defaults: AmountFieldStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.sm } }),
  amount: ({ tokens, state }) => ({
    text: { color: state.overLimit ? tokens.colors.danger : tokens.colors.foreground },
  }),
  error: ({ tokens }) => ({ text: textStyle(tokens, "footnote", tokens.colors.danger) }),
  presets: ({ tokens }) => ({
    layout: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: tokens.spacing.xs,
    },
  }),
};

function validValue(value: unknown): value is number {
  return isMinorAmount(value) && value >= 0;
}

type Edit = { value: number; currency: string; precision: number; draft: AmountDraft | undefined };

function Root({ locale = "en", showKeypad = true, ...props }: AmountFieldProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const [uncontrolled, setUncontrolled] = useState(
    validValue(props.defaultValue) ? props.defaultValue : 0,
  );
  const controlled = props.value !== undefined;
  const value = validValue(props.value ?? uncontrolled) ? (props.value ?? uncontrolled) : 0;
  const precision = currencyFractionDigits(props.currency);
  const maximum = amountEditMaximum(precision, props.max, props.maxDigits);
  const [edit, setEdit] = useState<Edit>();
  const current = useRef({ value, edit });
  const matchingEdit =
    edit?.value === value && edit.currency === props.currency && edit.precision === precision
      ? edit
      : undefined;
  useLayoutEffect(() => {
    current.current = { value, edit: matchingEdit };
    if (edit && !matchingEdit) setEdit(undefined);
  }, [value, edit, matchingEdit]);
  const read = useStableCallback(() => value);
  const settle = useSettleChange();

  const change = useStableCallback(
    (
      next: number,
      draft: AmountDraft | undefined,
      source: ActionSource,
      reason: AmountFieldDetails["reason"],
    ): ChangeStatus => {
      if (props.disabled) return "disabled";
      const previous = current.current.value;
      if (!validValue(next) || (next > maximum && !(reason === "key" && next < previous)))
        return "refused";
      if (next !== previous) {
        const details = Object.assign(actionDetails(source), { reason });
        props.onValueChange?.(next, details);
        if (details.defaultPrevented) return "refused";
      }
      const updated = { value: next, currency: props.currency, precision, draft };
      current.current = { value: next, edit: updated };
      if (!controlled) setUncontrolled(next);
      setEdit(updated);
      return !controlled || next === read() ? "accepted" : "requested";
    },
  );
  const press = useStableCallback((key: KeypadKey, source: ActionSource = "api"): ChangeStatus => {
    if (props.disabled) return "disabled";
    const { value: visible, edit: pending } = current.current;
    const draft =
      pending?.value === visible &&
      pending.currency === props.currency &&
      pending.precision === precision
        ? pending.draft
        : undefined;
    const next = editAmount(draft ?? draftFromMinor(visible, precision), key, precision);
    return next ? change(next.value, next.draft, source, "key") : "refused";
  });
  const actions = useMemo<AmountFieldActions>(
    () => ({
      press,
      setValue: (next, source = "api") => change(next, undefined, source, "set-value"),
    }),
    [change, press],
  );
  useLayoutEffect(() => props.api?.attach(actions), [props.api, actions]);
  const agentActions = useMemo(
    () => ({
      setValue: action(validValue, (next, source) =>
        settle(actions.setValue(next, source), next, read),
      ),
    }),
    [actions, read, settle],
  );

  const overLimit = validValue(props.limit) && value > props.limit;
  const state = useMemo(
    () => ({ value, overLimit, disabled: !!props.disabled }),
    [value, overLimit, props.disabled],
  );
  const localized = amountFieldLabels[fintechLanguage(locale)];
  const error = props.overLimitLabel ?? localized.limit;
  const showError = overLimit && error !== "";
  const money = { currency: props.currency, minorUnits: value };
  const formatted = formatMoneyParts(money, locale, false, matchingEdit?.draft);
  const { style } = usePartStyles(tokens, "default", "md", state, defaults, props.styles);
  const root = style("root");
  const amount = style("amount");
  const presets = style("presets");
  const errorPart = style("error");
  useAgentControl(props.agentId, {
    component: "AmountField",
    role: "textbox",
    name: props.label,
    value,
    text: formatted.text,
    state: { disabled: props.disabled },
    actions: agentActions,
  });

  return (
    <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
      <MoneyDisplayHost
        reducedMotion={theme.reducedMotion}
        duration={motionDuration(theme, "valueChange")}
        layout={amount.layout}
        style={amount.style}
        content={{
          ...formatted,
          label: showError ? props.label + ", " + error : props.label,
          color: amount.text?.color ?? tokens.colors.foreground,
          danger: overLimit,
        }}
      />
      <Semantics
        accessibilityHidden={!showError}
        layout={errorPart.layout}
        style={{ ...errorPart.style, opacity: showError ? (errorPart.style?.opacity ?? 1) : 0 }}
      >
        <Text {...errorPart.text}>{error}</Text>
      </Semantics>
      {!!props.quickAmounts?.length && (
        <View layout={presets.layout} style={presets.style}>
          {[
            ...new Set(props.quickAmounts.filter((next) => validValue(next) && next <= maximum)),
          ].map((next) => (
            <Button.Root
              key={next}
              variant="secondary"
              size="sm"
              disabled={props.disabled}
              label={formatMoney({ ...money, minorUnits: next }, locale)}
              styles={{ root: () => style("preset") }}
              onPress={(details) => {
                if (change(next, undefined, details.source, "preset") === "refused")
                  details.preventDefault();
              }}
            />
          ))}
        </View>
      )}
      {showKeypad && (
        <Keypad.Root
          label={props.keypadLabel ?? localized.keypad}
          labels={props.keypadLabels}
          locale={locale}
          decimal={precision > 0}
          disabled={props.disabled}
          layout={style("keypad").layout}
          onKeyPress={(key, details) => {
            if (press(key, details.source) === "refused") details.preventDefault();
          }}
        />
      )}
    </View>
  );
}

export const AmountField = { Root };
