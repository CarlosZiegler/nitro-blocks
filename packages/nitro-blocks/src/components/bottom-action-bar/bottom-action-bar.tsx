import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Text,
  View,
  useKeyboardInset,
  useSafeAreaInsets,
  type Animator,
  type SharedViewProps,
  type ViewRef,
} from "nitro-ui-renderer";
import { action, noArgs, useAgentControl, type Confirmation } from "../../agent";
import {
  useStableCallback,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type Controller,
} from "../../core";
import { DockHost } from "../../native/layout/dock-bar-host";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { motionCurve, motionDuration, textStyle, useTheme } from "../../theme";
import { Button } from "../button";
import { Capsule } from "../glass-surface/capsule";
import { LinkButton } from "../link-button";
import {
  bottomActionBarPrimitive,
  dockInset,
  formatRollingValue,
  pressDock,
  rollingColumns,
  type BottomActionBarActions,
  type BottomActionBarState,
  type RollingColumn,
} from "./primitive";

export type BottomActionBarPart = (typeof bottomActionBarPrimitive.parts)[number];
export type BottomActionBarStyles = PartStyles<
  BottomActionBarPart,
  "dock",
  "md",
  BottomActionBarState
>;

export type BottomActionBarProps = Pick<SharedViewProps, "layout"> & {
  /** Spoken name of the bar, and the agent name. The button keeps its own name. */
  label: string;
  /** Leading summary, usually the plan or the total. */
  price?: string;
  subtitle?: string;
  linkLabel?: string;
  /** Opens this URL. Takes precedence over `onLink` when both are set. */
  href?: string;
  onLink?: (details: ActionDetails) => void;
  /** Button name when `rollingValue` is omitted. */
  actionLabel: string;
  onAction: (details: ActionDetails) => void;
  busy?: boolean;
  busyLabel?: string;
  /** When set, the button label is `formatRolling(rollingValue)` and the digits roll. */
  rollingValue?: number;
  formatRolling?: (value: number) => string;
  /** Alert strip above the bar. It stays off the glass. */
  notice?: string;
  /** When set, ignores the scroll-under measurement. */
  occluded?: boolean;
  /** Lifts the bar above the keyboard. Default true. */
  avoidKeyboard?: boolean;
  /** Pads for the bottom safe area. Default true. */
  safeArea?: boolean;
  disabled?: boolean;
  /** Asked of the agent before the bar action and before the button action. */
  confirm?: Confirmation;
  styles?: BottomActionBarStyles;
  api?: Controller<BottomActionBarActions>;
  agentId?: string;
  children?: ReactNode;
};

type SlotProps = PartProps<BottomActionBarPart> & { children?: ReactNode };
type TextSlotProps = PartProps<BottomActionBarPart> & { children?: string };

type Instance = {
  style: PartStyleResolver<BottomActionBarPart>;
  label: string;
  price?: string;
  subtitle?: string;
  linkLabel?: string;
  href?: string;
  onLink?: (details: ActionDetails) => void;
  actionLabel: string;
  rollingText?: string;
  notice?: string;
  busy: boolean;
  busyLabel?: string;
  disabled: boolean;
  confirm?: Confirmation;
  press: (source: ActionSource) => ActionStatus;
};

const parts = createParts<BottomActionBarPart, Instance>("BottomActionBar");

const defaults: BottomActionBarStyles = {
  root: ({ tokens }) => ({
    layout: { gap: tokens.spacing.sm },
  }),
  notice: ({ tokens }) => ({
    layout: {
      paddingHorizontal: tokens.spacing.md,
      paddingVertical: tokens.spacing.xs,
    },
    style: {
      background: tokens.colors.surfaceSecondary,
      cornerRadius: tokens.radius.md,
    },
    text: textStyle(tokens, "footnote", tokens.colors.foreground),
  }),
  summary: ({ tokens }) => ({
    layout: { flexGrow: 1, flexShrink: 1, gap: tokens.spacing.xxs },
  }),
  price: ({ tokens }) => ({
    text: { ...textStyle(tokens, "title3"), fontWeight: "semibold" },
  }),
  subtitle: ({ tokens }) => ({
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
  link: () => ({}),
  action: () => ({}),
};

export function useBottomActionBarPart(
  props: PartProps<BottomActionBarPart>,
  defaultPart: BottomActionBarPart,
) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: BottomActionBarProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const keyboard = useKeyboardInset();
  const safeBottom = useSafeAreaInsets().bottom;
  const disabled = props.disabled ?? false;
  const busy = props.busy ?? false;
  const [reported, setReported] = useState<boolean | undefined>(undefined);
  const onOccludedChange = useStableCallback((next: boolean) => {
    setReported((current) => (current === next ? current : next));
  });
  const occluded = props.occluded ?? reported ?? false;
  const inset = dockInset(keyboard, props.safeArea === false ? 0 : safeBottom, props.avoidKeyboard !== false);
  const format = props.formatRolling ?? formatRollingValue;
  const rollingText = props.rollingValue !== undefined ? format(props.rollingValue) : undefined;
  const actionLabel = rollingText ?? props.actionLabel;

  const press = useStableCallback((source: ActionSource) =>
    pressDock(disabled, busy, source, (details) => props.onAction(details)),
  );
  const actions = useMemo(
    () => ({ press: (source?: ActionSource) => press(source ?? "api") }) satisfies BottomActionBarActions,
    [press],
  );
  useLayoutEffect(() => props.api?.attach(actions), [props.api, actions]);

  const agentActions = useMemo(
    () => ({
      press: action(noArgs, (_args, source) => press(source), props.confirm),
    }),
    [press, props.confirm],
  );
  useAgentControl(props.agentId, {
    component: "BottomActionBar",
    role: "group",
    name: props.label,
    value: props.price ?? rollingText ?? null,
    state: { disabled, busy },
    actions: agentActions,
  });

  const state: BottomActionBarState = { disabled, busy, occluded };
  const { style } = usePartStyles(tokens, "dock", "md", state, defaults, props.styles, "bottomActionBar");
  const instance = useMemo<Instance>(
    () => ({
      style,
      label: props.label,
      price: props.price,
      subtitle: props.subtitle,
      linkLabel: props.linkLabel,
      href: props.href,
      onLink: props.onLink,
      actionLabel,
      rollingText,
      notice: props.notice,
      busy,
      busyLabel: props.busyLabel,
      disabled,
      confirm: props.confirm,
      press,
    }),
    [
      style,
      props.label,
      props.price,
      props.subtitle,
      props.linkLabel,
      props.href,
      props.onLink,
      actionLabel,
      rollingText,
      props.notice,
      busy,
      props.busyLabel,
      disabled,
      props.confirm,
      press,
    ],
  );
  const root = style("root");
  const pad = {
    paddingTop: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.gutter,
    paddingBottom: Math.max(tokens.spacing.sm, inset.paddingBottom),
  };
  const row = props.children ?? (
    <View layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.md }}>
      <Summary />
      <Action />
    </View>
  );
  const bar = occluded ? (
    <Capsule variant="regular" style={{ cornerRadius: tokens.radius.lg }}>
      <View layout={pad}>{row}</View>
    </Capsule>
  ) : (
    <View layout={pad} style={{ background: tokens.colors.background }}>
      {row}
    </View>
  );

  return (
    <parts.Provider instance={instance}>
      <DockHost
        onOccludedChange={onOccludedChange}
        layout={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          marginBottom: inset.marginBottom,
          ...props.layout,
        }}
      >
        <Semantics role="group" label={props.label} layout={root.layout} style={root.style}>
          {occluded ? null : (
            <View
              isUserInteractionEnabled={false}
              layout={{ position: "absolute", top: 0, left: 0, right: 0, height: 1 }}
              style={{ background: tokens.colors.border }}
            />
          )}
          {props.notice ? (
            <View layout={{ paddingHorizontal: tokens.spacing.gutter, paddingTop: tokens.spacing.sm }}>
              <Notice />
            </View>
          ) : null}
          {bar}
        </Semantics>
      </DockHost>
    </parts.Provider>
  );
}

const Notice = memo(function Notice(props: TextSlotProps) {
  const { instance, part } = parts.usePart(props, "notice");
  const value = props.children ?? instance.notice;
  const { text, ...view } = instance.style(part);
  if (!value) return null;
  return (
    <Semantics role="alert" label={value} {...view}>
      <Semantics accessibilityHidden>
        <Text {...text}>{value}</Text>
      </Semantics>
    </Semantics>
  );
});

const Summary = memo(function Summary(props: SlotProps) {
  const { instance, part } = parts.usePart(props, "summary");
  const view = instance.style(part);
  return (
    <View layout={view.layout} style={view.style}>
      {props.children ?? (
        <>
          <Price />
          <Subtitle />
          <Link />
        </>
      )}
    </View>
  );
});

const Price = memo(function Price(props: TextSlotProps) {
  const { instance, part } = parts.usePart(props, "price");
  const value = props.children ?? instance.price;
  const { text, ...view } = instance.style(part);
  if (!value) return null;
  return <Text {...view} {...text}>{value}</Text>;
});

const Subtitle = memo(function Subtitle(props: TextSlotProps) {
  const { instance, part } = parts.usePart(props, "subtitle");
  const value = props.children ?? instance.subtitle;
  const { text, ...view } = instance.style(part);
  if (!value) return null;
  return <Text {...view} {...text}>{value}</Text>;
});

const Link = memo(function Link(props: TextSlotProps) {
  const { instance } = parts.usePart(props, "link");
  const label = props.children ?? instance.linkLabel;
  if (!label) return null;
  if (instance.href) return <LinkButton.Root label={label} href={instance.href} haptic="none" />;
  if (instance.onLink) return <LinkButton.Root label={label} onPress={instance.onLink} haptic="none" />;
  return null;
});

const Action = memo(function Action(props: SlotProps) {
  const { instance } = parts.usePart(props, "action");
  const roll = instance.rollingText !== undefined && !instance.busy;
  return (
    <Button.Root
      label={instance.actionLabel}
      busy={instance.busy}
      busyLabel={instance.busyLabel}
      disabled={instance.disabled}
      confirm={instance.confirm}
      onPress={(details) => {
        instance.press(details.source);
      }}
    >
      {roll ? (
        <Semantics accessibilityHidden layout={{ flexDirection: "row", alignItems: "center" }}>
          <RollingLabel text={instance.rollingText ?? ""} />
        </Semantics>
      ) : (
        props.children
      )}
    </Button.Root>
  );
});

function RollingLabel({ text }: { text: string }) {
  const previous = useRef(text);
  const from = previous.current;
  const columns = rollingColumns(from, text);
  const theme = useTheme();
  const reduced = theme.reducedMotion || motionDuration(theme, "valueChange") === 0;
  const duration = motionDuration(theme, "valueChange");
  const curve = motionCurve(theme.tokens.motion.easing.enter);
  const lineHeight = theme.tokens.text.callout.lineHeight;
  const color = theme.tokens.colors.accentForeground;
  useLayoutEffect(() => {
    previous.current = text;
  }, [text]);
  return (
    <View layout={{ flexDirection: "row", alignItems: "center" }}>
      {columns.map((column, index) => (
        <RollingGlyph
          key={`${text.length}-${index}`}
          column={column}
          reduced={reduced}
          duration={duration}
          curve={curve}
          lineHeight={lineHeight}
          color={color}
        />
      ))}
    </View>
  );
}

function RollingGlyph({
  column,
  reduced,
  duration,
  curve,
  lineHeight,
  color,
}: {
  column: RollingColumn;
  reduced: boolean;
  duration: number;
  curve: ReturnType<typeof motionCurve>;
  lineHeight: number;
  color: string;
}) {
  const ref = useRef<ViewRef>(null);
  const running = useRef<Animator | undefined>(undefined);
  const theme = useTheme();
  const paint = { ...textStyle(theme.tokens, "callout", color), fontWeight: "semibold" as const };
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view || !column.rolls || reduced) return;
    running.current?.stopAnimation(true);
    view.setTranslation(0, 0, 0);
    const animator = view.animate(duration, curve, () => view.setTranslation(0, -lineHeight, 0));
    running.current = animator;
    animator.startAnimation();
    return () => animator.stopAnimation(true);
  }, [column.from, column.to, column.rolls, reduced, duration, curve, lineHeight]);
  if (!column.rolls || reduced) return <Text {...paint}>{column.to}</Text>;
  return (
    <View layout={{ height: lineHeight, overflow: "hidden" }}>
      <View ref={ref}>
        <View layout={{ height: lineHeight, justifyContent: "center" }}>
          <Text {...paint}>{column.from}</Text>
        </View>
        <View layout={{ height: lineHeight, justifyContent: "center" }}>
          <Text {...paint}>{column.to}</Text>
        </View>
      </View>
    </View>
  );
}

export const BottomActionBar = { Root, Notice, Summary, Price, Subtitle, Link, Action };
