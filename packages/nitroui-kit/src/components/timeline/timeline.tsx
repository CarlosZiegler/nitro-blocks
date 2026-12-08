import {
  Children,
  isValidElement,
  memo,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  createContext,
  type ReactElement,
  type ReactNode,
} from "react";
import { Text, View, type Animator, type SharedViewProps, type ViewRef } from "nitro-ui-renderer";
import { action, useAgentControl, type AgentAction } from "../../agent";
import { useStableCallback, type ActionSource, type Controller } from "../../core";
import { notify } from "../../native/actions/haptics";
import { Icon } from "../../native/icon";
import { PulseHost } from "../../native/feedback/pulse-mark";
import { Semantics } from "../../native/semantics";
import { selectionChildren } from "../../native/selection/children";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { motionCurve, motionDuration, textStyle, useTheme, type Theme } from "../../theme";
import {
  checkMotion,
  connectorFilled,
  connectorMotion,
  createTimelineModel,
  pulseActive,
  timelineItemAccessibility,
  timelineLabel,
  timelineLabels,
  timelinePrimitive,
  timelineValue,
  type TimelineActions,
  type TimelineItem,
  type TimelineLabels,
  type TimelineLocale,
  type TimelineOptions,
  type TimelineOrientation,
  type TimelineState,
  type TimelineStatus,
} from "./primitive";

export type {
  TimelineItem,
  TimelineLabels,
  TimelineLocale,
  TimelineOrientation,
  TimelineStatus,
} from "./primitive";

export type TimelinePart = (typeof timelinePrimitive.parts)[number];
export type TimelineStyles = PartStyles<TimelinePart, TimelineOrientation, "md", TimelineState>;

export type TimelineProps = Pick<SharedViewProps, "layout"> & {
  /** Spoken name of the whole log. */
  label: string;
  orientation?: TimelineOrientation;
  items?: readonly TimelineItem[];
  /** Copy for the step sentence. Defaults to English. */
  locale?: TimelineLocale;
  labels?: TimelineLabels;
  onComplete?: TimelineOptions["onComplete"];
  styles?: TimelineStyles;
  api?: Controller<TimelineActions>;
  agentId?: string;
  children?: ReactNode;
};

export type TimelineItemProps = PartProps<TimelinePart> & TimelineItem & { children?: ReactNode };
type SlotProps = PartProps<TimelinePart> & { children?: ReactNode };
type TextSlotProps = PartProps<TimelinePart> & { children?: string };

type Instance = {
  style: PartStyleResolver<TimelinePart>;
  label: string;
  orientation: TimelineOrientation;
  items: readonly TimelineItem[];
  labels: TimelineLabels;
  complete: (id: string, source?: ActionSource) => ReturnType<ReturnType<typeof createTimelineModel>["complete"]>["status"];
};

type RowModel = {
  item: TimelineItem;
  index: number;
  count: number;
  trailing: boolean;
};

const EMPTY: readonly TimelineItem[] = [];
const RowContext = createContext<RowModel | undefined>(undefined);
const parts = createParts<TimelinePart, Instance>("Timeline");

const defaults: TimelineStyles = {
  root: ({ tokens, variant }) => ({
    layout: {
      flexDirection: variant === "horizontal" ? "row" : "column",
      alignItems: variant === "horizontal" ? "flex-start" : "stretch",
      gap: tokens.spacing.md,
    },
  }),
  item: ({ tokens, variant }) => ({
    layout: {
      flexDirection: variant === "horizontal" ? "column" : "row",
      flexGrow: variant === "horizontal" ? 1 : undefined,
      flexBasis: variant === "horizontal" ? 0 : undefined,
      gap: tokens.spacing.sm,
      minHeight: tokens.control.md,
    },
  }),
  indicator: () => ({}),
  connector: ({ tokens }) => ({
    style: { background: tokens.colors.border },
  }),
  title: ({ tokens }) => ({
    text: { ...textStyle(tokens, "headline"), fontWeight: "semibold" },
  }),
  description: ({ tokens }) => ({
    text: textStyle(tokens, "subheadline", tokens.colors.muted),
  }),
  time: ({ tokens }) => ({
    text: textStyle(tokens, "caption1", tokens.colors.muted),
  }),
  icon: ({ tokens }) => ({
    text: textStyle(tokens, "caption1", tokens.colors.accentForeground),
  }),
};

export function useTimelinePart(props: PartProps<TimelinePart>, defaultPart: TimelinePart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function useRow(): RowModel {
  const row = useContext(RowContext);
  if (!row) throw new Error("Timeline item parts must be inside Timeline.Item.");
  return row;
}

function Root(props: TimelineProps) {
  const { tokens } = useTheme();
  const orientation = props.orientation ?? "vertical";
  const labels = props.labels ?? timelineLabels(props.locale ?? "en");
  const childNodes = useMemo(() => selectionChildren(props.children), [props.children]);
  const childItems = useMemo(() => childNodes.filter(isTimelineItem), [childNodes]);
  const items = props.items ?? (childItems.length > 0 ? childItems.map((child) => itemOf(child.props)) : EMPTY);
  const options = useRef<TimelineOptions>({ items, onComplete: props.onComplete });
  options.current = { items, onComplete: props.onComplete };
  const [model] = useState(() => createTimelineModel(() => options.current));
  const complete = useStableCallback((id: string, source: ActionSource = "api") => {
    const result = model.complete(id, source);
    if (source === "user" && result.completed) notify("success");
    return result.status;
  });
  const actions = useMemo(() => ({ complete }) satisfies TimelineActions, [complete]);
  useLayoutEffect(() => props.api?.attach(actions), [props.api, actions]);

  const agentActions = useMemo<Record<string, AgentAction>>(
    () => ({
      complete: action(
        (input: unknown): input is string => typeof input === "string",
        (id, source) => complete(id, source),
      ),
    }),
    [complete],
  );
  useAgentControl(props.agentId, {
    component: "Timeline",
    role: "group",
    name: props.label,
    value: timelineValue(items),
    options: items.map((item) => ({ key: item.id, name: item.title })),
    actions: agentActions,
  });

  const state: TimelineState = { orientation, current: timelineValue(items) };
  const { style } = usePartStyles(tokens, orientation, "md", state, defaults, props.styles, "timeline");
  const instance = useMemo<Instance>(
    () => ({ style, label: props.label, orientation, items, labels, complete }),
    [style, props.label, orientation, items, labels, complete],
  );
  const root = style("root");
  const body = props.items
    ? items.map((item) => <Item key={item.id} {...item} />)
    : childItems.length > 0
      ? props.children
      : null;

  return (
    <parts.Provider instance={instance}>
      <Semantics role="group" label={props.label} layout={{ ...root.layout, ...props.layout }} style={root.style}>
        {body}
      </Semantics>
    </parts.Provider>
  );
}

function isTimelineItem(child: ReactNode): child is ReactElement<TimelineItemProps> {
  return isValidElement(child) && child.type === Item;
}

function itemOf(props: TimelineItemProps): TimelineItem {
  return {
    id: props.id,
    title: props.title,
    description: props.description,
    time: props.time,
    icon: props.icon,
    status: props.status,
  };
}

const Item = memo(function Item(props: TimelineItemProps) {
  const { instance } = parts.usePart(props, "item");
  const item = itemOf(props);
  const index = Math.max(0, instance.items.findIndex((entry) => entry.id === item.id));
  const row = useMemo<RowModel>(
    () => ({ item, index, count: instance.items.length, trailing: index < instance.items.length - 1 }),
    [item, index, instance.items.length],
  );
  const spoken = timelineLabel(
    instance.labels,
    index + 1,
    instance.items.length,
    item.status,
    item.time,
    item.title,
    item.description,
  );
  const extra = Children.toArray(props.children).length > 0;
  const a11y = timelineItemAccessibility(extra);
  const resolved = instance.style("item");
  const horizontal = instance.orientation === "horizontal";
  const marks = (
    <View layout={{ flexDirection: horizontal ? "row" : "column", alignItems: "center" }}>
      <Indicator />
      {row.trailing ? <Connector /> : null}
    </View>
  );
  const copy = (
    <>
      <Title />
      <Description />
      <Time />
    </>
  );

  // A labeled parent is one stop and hides every child. Extra children sit beside the sentence.
  return (
    <RowContext.Provider value={row}>
      {extra ? (
        <View layout={resolved.layout} style={resolved.style}>
          <View layout={{ flexDirection: horizontal ? "column" : "row", gap: 8, flexGrow: 1 }}>
            <Semantics accessibilityHidden>{marks}</Semantics>
            <View layout={{ flexGrow: 1, flexShrink: 1, gap: 2 }}>
              <Semantics role={a11y.sentenceRole} label={spoken}>
                <Semantics accessibilityHidden>{copy}</Semantics>
              </Semantics>
              {props.children}
            </View>
          </View>
        </View>
      ) : (
        <Semantics label={spoken} layout={resolved.layout} style={resolved.style}>
          <Semantics accessibilityHidden layout={{ flexDirection: horizontal ? "column" : "row", gap: 8, flexGrow: 1 }}>
            {marks}
            <View layout={{ flexGrow: 1, flexShrink: 1, gap: 2 }}>{copy}</View>
          </Semantics>
        </Semantics>
      )}
    </RowContext.Provider>
  );
});

const Indicator = memo(function Indicator(props: SlotProps) {
  const theme = useTheme();
  const { instance, part } = parts.usePart(props, "indicator");
  const row = useRow();
  const { text } = instance.style(part);
  const status = row.item.status;
  const pulse = pulseActive(status, theme.reducedMotion);
  const iconColor = text?.color ?? (status === "failed" ? theme.tokens.colors.danger : theme.tokens.colors.accent);
  const custom = row.item.icon;
  const showCheck = !custom && status !== "failed";
  return (
    <View layout={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}>
      {pulse ? (
        <PulseHost
          animating
          cycleDuration={theme.tokens.motion.duration.shimmerCycle}
          layout={{ position: "absolute", width: 22, height: 22 }}
          style={{ background: theme.tokens.colors.accent, opacity: 0.28, cornerRadius: 11 }}
        />
      ) : null}
      {custom ? (
        <Icon
          symbol={custom}
          size={text?.fontSize ?? 14}
          color={iconColor}
        />
      ) : status === "failed" ? (
        <Icon symbol="xmark" size={text?.fontSize ?? 12} color={iconColor} />
      ) : status !== "done" ? (
        <View
          layout={{
            width: status === "upcoming" ? 10 : 12,
            height: status === "upcoming" ? 10 : 12,
            borderWidth: status === "upcoming" ? 1.5 : 0,
          }}
          style={{
            background: status === "upcoming" ? undefined : theme.tokens.colors.accent,
            borderColor: theme.tokens.colors.border,
            cornerRadius: 6,
          }}
        />
      ) : null}
      {showCheck ? (
        <Pop selected={status === "done"} spring="bouncy" theme={theme}>
          <Icon symbol="checkmark" size={text?.fontSize ?? 12} color={iconColor} />
        </Pop>
      ) : null}
    </View>
  );
});

const Connector = memo(function Connector(props: SlotProps) {
  const theme = useTheme();
  const { instance, part } = parts.usePart(props, "connector");
  const row = useRow();
  const horizontal = instance.orientation === "horizontal";
  const filled = connectorFilled(row.item.status);
  const track = instance.style(part);
  const ref = useRef<ViewRef>(null);
  const running = useRef<Animator | undefined>(undefined);
  const shown = useRef<boolean | undefined>(undefined);
  const reduced = theme.reducedMotion;
  const duration = motionDuration(theme, "stateChange");
  const curve = motionCurve(theme.tokens.motion.easing.enter);
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view) return;
    const motion = connectorMotion({ reduced, filled, seen: shown.current !== undefined });
    const unchanged = shown.current === filled;
    shown.current = filled;
    if (unchanged && motion.kind !== "rest") return;
    running.current?.stopAnimation(true);
    running.current = undefined;
    const apply = (scale: number) => {
      if (horizontal) view.setScale(scale, 1, 1);
      else view.setScale(1, scale, 1);
    };
    if (motion.kind === "rest" || unchanged || duration === 0) {
      apply(motion.kind === "fill" ? motion.to : motion.scale);
      return;
    }
    apply(motion.from);
    const animator = view.animate(duration, curve, () => apply(motion.to));
    running.current = animator;
    animator.startAnimation();
  }, [filled, reduced, horizontal, duration, curve]);
  useLayoutEffect(() => () => running.current?.stopAnimation(true), []);
  return (
    <View
      layout={
        horizontal
          ? { flexGrow: 1, height: 2, marginHorizontal: theme.tokens.spacing.xs }
          : { width: 2, flexGrow: 1, minHeight: theme.tokens.spacing.lg, marginVertical: theme.tokens.spacing.xxs }
      }
      style={track.style}
    >
      <View
        ref={ref}
        isUserInteractionEnabled={false}
        layout={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
        style={{ background: filled ? theme.tokens.colors.accent : theme.tokens.colors.border }}
      />
    </View>
  );
});

const Title = memo(function Title(props: TextSlotProps) {
  const { instance, part } = parts.usePart(props, "title");
  const row = useRow();
  const { text, ...view } = instance.style(part);
  return <Text {...view} {...text}>{props.children ?? row.item.title}</Text>;
});

const Description = memo(function Description(props: TextSlotProps) {
  const { instance, part } = parts.usePart(props, "description");
  const row = useRow();
  const value = props.children ?? row.item.description;
  const { text, ...view } = instance.style(part);
  if (!value) return null;
  return <Text {...view} {...text}>{value}</Text>;
});

const Time = memo(function Time(props: TextSlotProps) {
  const { instance, part } = parts.usePart(props, "time");
  const row = useRow();
  const value = props.children ?? row.item.time;
  const { text, ...view } = instance.style(part);
  if (!value) return null;
  return <Text {...view} {...text}>{value}</Text>;
});

const IconSlot = memo(function IconSlot(props: SlotProps) {
  const { instance, part } = parts.usePart(props, "icon");
  const row = useRow();
  const { text } = instance.style(part);
  if (!row.item.icon) return null;
  return <Icon symbol={row.item.icon} size={text?.fontSize ?? 14} color={text?.color} />;
});

function Pop({
  selected,
  spring,
  theme,
  children,
}: {
  selected: boolean;
  spring: "snappy" | "bouncy";
  theme: Theme;
  children: ReactNode;
}) {
  const ref = useRef<ViewRef>(null);
  const running = useRef<Animator | undefined>(undefined);
  const shown = useRef<boolean | undefined>(undefined);
  const reduced = theme.reducedMotion;
  const spec = theme.tokens.motion.spring[spring];
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view) return;
    const seen = shown.current !== undefined;
    const unchanged = shown.current === selected;
    const motion = checkMotion({ reduced, selected, seen });
    shown.current = selected;
    if (unchanged && motion.kind !== "rest") return;
    running.current?.stopAnimation(true);
    running.current = undefined;
    if (motion.kind !== "spring" || unchanged) {
      view.opacity = selected ? 1 : 0;
      view.setScale(1, 1, 1);
      return;
    }
    view.opacity = 0;
    view.setScale(motion.fromScale, motion.fromScale, 1);
    const animator = view.animateSpring(spec.duration, spec.dampingRatio, () => {
      view.opacity = 1;
      view.setScale(1, 1, 1);
    });
    running.current = animator;
    animator.startAnimation();
  }, [selected, reduced, spec.duration, spec.dampingRatio]);
  useLayoutEffect(() => () => running.current?.stopAnimation(true), []);
  return (
    <View
      ref={ref}
      isUserInteractionEnabled={false}
      layout={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        alignItems: "center",
        justifyContent: "center",
      }}
      style={{ opacity: 0 }}
    >
      {children}
    </View>
  );
}

export const Timeline = {
  Root,
  Item,
  Indicator,
  Connector,
  Title,
  Description,
  Time,
  Icon: IconSlot,
};
