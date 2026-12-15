import { useLayoutEffect, useMemo, useRef } from "react";
import { Text, View, type Animator, type SharedViewProps, type ViewRef } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import {
  useSettleChange,
  useStableCallback,
  type ActionDetails,
  type ActionSource,
  type Controller,
  type ValueOptions,
} from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { isFintechRtl } from "../../native/fintech/locale";
import { Semantics } from "../../native/semantics";
import { impact } from "../../native/actions/haptics";
import { usePartStyles, type PartStyles } from "../../parts";
import { motionCurve, motionDuration, textStyle, useTheme } from "../../theme";
import { formatMoney, type Money } from "../amount-field/money";
import {
  createExchangeDirection,
  type exchangePairPrimitive,
  type ExchangePairActions,
  type ExchangePairState,
} from "./primitive";

export type ExchangePairPart = (typeof exchangePairPrimitive.parts)[number];
export type ExchangePairStyles = PartStyles<ExchangePairPart, "default", "md", ExchangePairState>;
/** `inline` places the two amounts side by side; `block` stacks them vertically. */
export type ExchangePairDirection = "inline" | "block";
export interface ExchangePairProps
  extends
    Omit<ValueOptions<boolean>, "onValueCommit" | "onValueChange">,
    Pick<SharedViewProps, "layout"> {
  /** The quote amounts in their original direction. */
  from: Money;
  to: Money;
  /** A localized rate line for each quote direction, provided by the app. */
  rate: string;
  reverseRate: string;
  fromLabel: string;
  toLabel: string;
  swapLabel: string;
  locale?: string;
  /** Arrangement of the two quote cards. Defaults to `"inline"`. */
  direction?: ExchangePairDirection;
  /** `value` and `defaultValue` are true when the quote is reversed. */
  api?: Controller<ExchangePairActions>;
  onValueChange?(reversed: boolean, details: ActionDetails & { reason: "swap" }): void;
  agentId?: string;
  styles?: ExchangePairStyles;
}

const SWAP_SIZE = 48;

const defaults: ExchangePairStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.xs } }),
  card: ({ tokens }) => ({
    layout: { flex: 1, minWidth: 0, padding: tokens.spacing.md, gap: tokens.spacing.xs },
    style: { background: tokens.colors.default, cornerRadius: tokens.radius.card },
  }),
  label: ({ tokens }) => ({ text: textStyle(tokens, "footnote", tokens.colors.muted) }),
  amount: ({ tokens }) => ({ text: textStyle(tokens, "title3", tokens.colors.foreground) }),
  swap: ({ tokens }) => ({
    layout: {
      width: SWAP_SIZE,
      height: SWAP_SIZE,
      minWidth: SWAP_SIZE,
      minHeight: SWAP_SIZE,
      alignItems: "center",
      justifyContent: "center",
    },
    style: {
      background: tokens.colors.accentSoft,
      cornerRadius: tokens.radius.full,
      borderWidth: 2,
      borderColor: tokens.colors.background,
    },
    text: textStyle(tokens, "title3", tokens.colors.accentSoftForeground),
  }),
  rate: ({ tokens }) => ({ text: textStyle(tokens, "footnote", tokens.colors.muted) }),
};

function Root(props: ExchangePairProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const options = useRef(props);
  useLayoutEffect(() => {
    options.current = props;
  });
  const store = useMemo(
    () =>
      createExchangeDirection(() => ({
        ...options.current,
        onValueChange: (value, details) =>
          options.current.onValueChange?.(
            value,
            Object.assign(details, { reason: "swap" as const }),
          ),
      })),
    [],
  );
  const localValue = useValueSnapshot(store.snapshot);
  const reversed = props.value ?? localValue;
  const state = useMemo(
    () => ({ reversed, disabled: !!props.disabled }),
    [props.disabled, reversed],
  );
  const settle = useSettleChange();
  const swap = useStableCallback((source: ActionSource = "api") => store.swap(source));
  const actions = useMemo(() => ({ swap }), [swap]);
  useLayoutEffect(() => props.api?.attach(actions), [props.api, actions]);

  const agentActions = useMemo(
    () => ({
      swap: action(noArgs, (_, source) => {
        const next = !store.get();
        return settle(swap(source), next, store.get);
      }),
    }),
    [settle, store, swap],
  );
  useAgentControl(props.agentId, {
    component: "ExchangePair",
    role: "button",
    name: props.swapLabel,
    value: reversed ? props.reverseRate : props.rate,
    state: { disabled: props.disabled },
    actions: agentActions,
  });

  const forward = useRef<ViewRef>(null);
  const backward = useRef<ViewRef>(null);
  const icon = useRef<ViewRef>(null);
  const initial = useRef(reversed);
  const last = useRef(reversed);
  const angle = useRef(0);
  const running = useRef<Animator[]>([]);

  const stop = () => {
    running.current.forEach((animation) => animation.stopAnimation(true));
    running.current = [];
  };
  useLayoutEffect(() => stop, []);
  useLayoutEffect(() => {
    const changed = last.current !== reversed;
    last.current = reversed;
    const duration = motionDuration(theme, "valueChange");
    const symbol = icon.current;
    const normal = forward.current;
    const reverse = backward.current;
    if (!normal || !reverse || !symbol) return;
    if (!duration) {
      stop();
      symbol.setRotation(0);
      angle.current = 0;
      normal.opacity = reversed ? 0 : 1;
      reverse.opacity = reversed ? 1 : 0;
      return;
    }
    if (!changed) return;
    stop();
    angle.current = (angle.current + 179) % 360;
    const curve = motionCurve("easeOut");
    running.current = [
      normal.animate(duration, curve, () => {
        normal.opacity = reversed ? 0 : 1;
      }),
      reverse.animate(duration, curve, () => {
        reverse.opacity = reversed ? 1 : 0;
      }),
      symbol.animate(duration, curve, () => {
        symbol.setRotation(angle.current);
      }),
    ];
    running.current.forEach((animation) => animation.startAnimation());
  }, [reversed, theme.reducedMotion, theme.tokens.motion]);

  const { style } = usePartStyles(tokens, "default", "md", state, defaults, props.styles);
  const root = style("root");
  const card = style("card");
  const button = style("swap");
  const quotedFrom = formatMoney(props.from, props.locale);
  const quotedTo = formatMoney(props.to, props.locale);
  const valueStyle = style("amount");
  const labelStyle = style("label");
  const rtl = isFintechRtl(props.locale ?? "en");
  const direction: ExchangePairDirection = props.direction ?? "inline";
  const isBlock = direction === "block";
  const axis = {
    flexDirection: isBlock
      ? ("column" as const)
      : rtl
        ? ("row-reverse" as const)
        : ("row" as const),
    gap: tokens.spacing.xs,
  };
  const layer = { position: "absolute" as const, top: 0, bottom: 0, left: 0, right: 0, ...axis };
  const swapWidth = (button.layout?.width as number | undefined) ?? SWAP_SIZE;
  const swapHeight = (button.layout?.height as number | undefined) ?? SWAP_SIZE;
  const swapOverlay = {
    position: "absolute" as const,
    top: "50%" as const,
    left: "50%" as const,
    marginTop: -swapHeight / 2,
    marginLeft: -swapWidth / 2,
  };
  const renderCard = (label: string, value: string) => (
    <View layout={card.layout} style={card.style}>
      <Text layout={labelStyle.layout} {...labelStyle.text}>
        {label}
      </Text>
      <Text layout={valueStyle.layout} {...valueStyle.text}>
        {value}
      </Text>
    </View>
  );
  return (
    <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
      <View layout={{ ...axis, alignItems: "stretch" }}>
        <Semantics
          role="text"
          label={props.fromLabel + ", " + props.toLabel}
          layout={{ flex: 1 }}
          value={(reversed ? quotedTo : quotedFrom) + ", " + (reversed ? quotedFrom : quotedTo)}
        >
          <Semantics accessibilityHidden layout={axis} style={{ opacity: 0 }}>
            {renderCard(props.fromLabel, reversed ? quotedTo : quotedFrom)}
            {renderCard(props.toLabel, reversed ? quotedFrom : quotedTo)}
          </Semantics>
          <Semantics accessibilityHidden layout={layer}>
            <View
              ref={forward}
              layout={{ ...axis, flex: 1 }}
              style={{ opacity: initial.current ? 0 : 1 }}
            >
              {renderCard(props.fromLabel, quotedFrom)}
              {renderCard(props.toLabel, quotedTo)}
            </View>
          </Semantics>
          <Semantics accessibilityHidden layout={layer}>
            <View
              ref={backward}
              layout={{ ...axis, flex: 1 }}
              style={{ opacity: initial.current ? 1 : 0 }}
            >
              {renderCard(props.fromLabel, quotedTo)}
              {renderCard(props.toLabel, quotedFrom)}
            </View>
          </Semantics>
        </Semantics>
        <Semantics
          role="button"
          label={props.swapLabel}
          disabled={props.disabled}
          layout={{ ...button.layout, ...swapOverlay }}
          style={button.style}
          onActivateWithOrigin={(touch) => {
            const result = swap("user");
            if (touch && (result === "accepted" || result === "requested")) impact("light");
          }}
        >
          <View ref={icon}>
            <Text {...button.text}>⇄</Text>
          </View>
        </Semantics>
      </View>
      <Text {...style("rate").text}>{reversed ? props.reverseRate : props.rate}</Text>
    </View>
  );
}

export const ExchangePair = { Root };
