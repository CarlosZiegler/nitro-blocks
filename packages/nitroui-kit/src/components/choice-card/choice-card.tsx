import {
  Children,
  isValidElement,
  memo,
  useContext,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  createContext,
  type ReactElement,
  type ReactNode,
} from "react";
import { Text, View, type Animator, type SharedViewProps, type ViewRef } from "nitro-ui-renderer";
import { action, useAgentControl, type AgentAction } from "../../agent";
import {
  useStableCallback,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
  type Controller,
} from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { selectionChanged } from "../../native/actions/haptics";
import { Icon } from "../../native/icon";
import { CollapsibleHost } from "../../native/layout/collapsible-host";
import { Semantics } from "../../native/semantics";
import { selectionChildren } from "../../native/selection/children";
import {
  createParts,
  usePartStyles,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
} from "../../parts";
import { motionCurve, motionDuration, textStyle, useTheme, type Theme } from "../../theme";
import {
  choiceCardLabels,
  choiceCardPrimitive,
  choiceContentSource,
  choiceItemAnatomy,
  choicePosition,
  choiceSpokenLabel,
  createChoiceCardStore,
  indicatorMotion,
  normalizeChoiceKeys,
  sameChoiceItems,
  sameChoiceKeys,
  shouldHapticSelection,
  type ChoiceCardActions,
  type ChoiceCardItem,
  type ChoiceCardLabels,
  type ChoiceCardOptions,
  type ChoiceCardSelection,
  type ChoiceCardSize,
  type ChoiceCardState,
  type ChoiceCardVariant,
  type ChoiceLocale,
  type ChoiceToggleResult,
} from "./primitive";

export type {
  ChoiceCardItem,
  ChoiceCardLabels,
  ChoiceCardSelection,
  ChoiceCardSize,
  ChoiceCardVariant,
  ChoiceLocale,
} from "./primitive";

export type ChoiceCardPart = (typeof choiceCardPrimitive.parts)[number];
export type ChoiceCardStyles = PartStyles<ChoiceCardPart, ChoiceCardVariant, ChoiceCardSize, ChoiceCardState>;

export type ChoiceCardProps = Pick<SharedViewProps, "layout"> &
  Omit<ChoiceCardOptions, "items"> & {
    /** Spoken group name, and the agent name. */
    label: string;
    hint?: string;
    items?: readonly ChoiceCardItem[];
    variant?: ChoiceCardVariant;
    /** `single` is a radio group. `multiple` is a checkbox group. */
    selection?: ChoiceCardSelection;
    size?: ChoiceCardSize;
    /** Copy for the position phrase and the struck-through price. Defaults to English. */
    locale?: ChoiceLocale;
    /** Replaces the locale copy. */
    labels?: ChoiceCardLabels;
    styles?: ChoiceCardStyles;
    api?: Controller<ChoiceCardActions>;
    agentId?: string;
    children?: ReactNode;
  };

export type ChoiceCardItemProps = PartProps<ChoiceCardPart> &
  ChoiceCardItem & {
    children?: ReactNode;
  };

type SlotProps = PartProps<ChoiceCardPart> & { children?: ReactNode };
type TextSlotProps = PartProps<ChoiceCardPart> & { children?: string };

type Instance = {
  style: PartStyleResolver<ChoiceCardPart>;
  label: string;
  hint?: string;
  variant: ChoiceCardVariant;
  selection: ChoiceCardSelection;
  size: ChoiceCardSize;
  disabled: boolean;
  disabledKeys: ReadonlySet<string>;
  value: readonly string[];
  items: readonly ChoiceCardItem[];
  labels: ChoiceCardLabels;
  toggle: (key: string, source: ActionSource) => ChoiceToggleResult;
};

type ItemModel = {
  item: ChoiceCardItem;
  index: number;
  selected: boolean;
  disabled: boolean;
};

const EMPTY_ITEMS: readonly ChoiceCardItem[] = [];
const EMPTY_KEYS: readonly string[] = [];
const ItemContext = createContext<ItemModel | undefined>(undefined);
const parts = createParts<ChoiceCardPart, Instance>("ChoiceCard");

const defaults: ChoiceCardStyles = {
  root: ({ tokens, variant }) => ({
    layout: {
      flexDirection: variant === "grid" ? "row" : "column",
      flexWrap: variant === "grid" ? "wrap" : "nowrap",
      alignItems: variant === "grid" ? "stretch" : undefined,
      gap: tokens.spacing.sm,
    },
  }),
  label: ({ tokens, variant, state }) => ({
    layout: variant === "grid" ? { width: "100%" } : undefined,
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: { ...textStyle(tokens, "callout", tokens.colors.foreground), fontWeight: "semibold" },
  }),
  hint: ({ tokens, variant, state }) => ({
    layout: variant === "grid" ? { width: "100%" } : undefined,
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
  item: ({ tokens, variant, size, state }) => ({
    layout: {
      minHeight: variant === "grid" ? 96 : size === "lg" ? tokens.control.lg : tokens.control.md,
      width: variant === "grid" ? "47%" : undefined,
      padding: size === "lg" ? tokens.spacing.lg : size === "sm" ? tokens.spacing.sm : tokens.spacing.md,
      gap: tokens.spacing.sm,
      borderWidth: 1,
    },
    style: {
      background: tokens.colors.surface,
      borderColor: tokens.colors.border,
      cornerRadius: tokens.radius.card,
      cornerCurve: "continuous",
      opacity: state.disabled ? tokens.opacity.disabled : 1,
    },
  }),
  indicator: ({ tokens }) => ({
    text: textStyle(tokens, "caption1", tokens.colors.accentForeground),
  }),
  title: ({ tokens, size }) => ({
    text: {
      ...textStyle(tokens, size === "lg" ? "title3" : "headline"),
      fontWeight: "semibold",
    },
  }),
  description: ({ tokens }) => ({
    text: textStyle(tokens, "subheadline", tokens.colors.muted),
  }),
  price: ({ tokens }) => ({
    text: { ...textStyle(tokens, "headline"), fontWeight: "semibold" },
  }),
  badge: ({ tokens }) => ({
    layout: {
      paddingHorizontal: tokens.spacing.sm,
      paddingVertical: tokens.spacing.xxs,
    },
    style: {
      background: tokens.colors.accentSoft,
      cornerRadius: tokens.radius.pill,
    },
    text: {
      ...textStyle(tokens, "caption2", tokens.colors.accentSoftForeground),
      fontWeight: "semibold",
    },
  }),
  icon: ({ tokens }) => ({
    text: textStyle(tokens, "body", tokens.colors.foreground),
  }),
  content: ({ tokens }) => ({
    layout: { paddingTop: tokens.spacing.sm },
    text: textStyle(tokens, "subheadline", tokens.colors.muted),
  }),
};

export function useChoiceCardPart(props: PartProps<ChoiceCardPart>, defaultPart: ChoiceCardPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function useItem(): ItemModel {
  const model = useContext(ItemContext);
  if (!model) throw new Error("ChoiceCard item parts must be inside ChoiceCard.Item.");
  return model;
}

function useStableKeys(keys: readonly string[]): readonly string[] {
  const ref = useRef(keys);
  if (!sameChoiceKeys(ref.current, keys)) ref.current = keys;
  return ref.current;
}

type Pending = { expected: readonly string[]; resolve(status: ActionStatus): void };

function Root(props: ChoiceCardProps) {
  const { tokens } = useTheme();
  const selection = props.selection ?? "single";
  const variant = props.variant ?? "list";
  const size = props.size ?? "md";
  const disabled = props.disabled ?? false;
  const labels = props.labels ?? choiceCardLabels(props.locale ?? "en");
  const disabledKeys = useStableKeys(props.disabledKeys ?? EMPTY_KEYS);
  const childNodes = useMemo(() => selectionChildren(props.children), [props.children]);
  const childItems = useMemo(
    () => childNodes.filter(isChoiceItem),
    [childNodes],
  );
  const collected = useMemo(
    () => (props.items ? undefined : childItems.map((child) => itemOf(child.props))),
    [props.items, childItems],
  );
  const rawItems = props.items ?? collected ?? EMPTY_ITEMS;
  const itemsRef = useRef(rawItems);
  if (!sameChoiceItems(itemsRef.current, rawItems)) itemsRef.current = rawItems;
  const items = itemsRef.current;

  const options: ChoiceCardOptions = {
    selection,
    value: props.value,
    defaultValue: props.defaultValue,
    disabled,
    disabledKeys,
    items,
    onValueChange: props.onValueChange,
  };
  const committed = useRef(options);
  committed.current = options;
  const pending = useRef<Pending[]>([]);
  const [, reconcile] = useReducer((revision: number) => revision + 1, 0);
  const [model] = useState(() => createChoiceCardStore(() => committed.current));

  useLayoutEffect(() => {
    committed.current = options;
    const current = model.get();
    for (const request of pending.current.splice(0)) {
      request.resolve(sameChoiceKeys(current, request.expected) ? "accepted" : "refused");
    }
  });

  useLayoutEffect(
    () => () => {
      for (const request of pending.current.splice(0)) request.resolve("refused");
    },
    [],
  );

  useLayoutEffect(() => props.api?.attach(model.actions), [props.api, model]);

  const settle = useStableCallback(
    (status: ChangeStatus, expected: readonly string[]): ActionStatus | Promise<ActionStatus> => {
      if (status !== "requested") return status;
      return new Promise((resolve) => {
        pending.current.push({ expected, resolve });
        reconcile();
      });
    },
  );

  const localValue = useValueSnapshot(model.snapshot);
  const value = useStableKeys(normalizeChoiceKeys(props.value ?? localValue, selection, items));
  const state: ChoiceCardState = { disabled, selection, value };
  const { style } = usePartStyles(tokens, variant, size, state, defaults, props.styles, "choiceCard");
  const toggle = useStableCallback((key: string, source: ActionSource) => model.toggle(key, source));
  const disabledSet = useMemo(() => new Set(disabledKeys), [disabledKeys]);

  const agentActions = useMemo(() => {
    const isString = (input: unknown): input is string => typeof input === "string";
    const actions: Record<string, AgentAction> = {
      select: action(isString, (key, source) => {
        const result = model.select(key, source);
        return settle(result.status, result.next);
      }),
      toggle: action(isString, (key, source) => {
        const result = model.toggle(key, source);
        return settle(result.status, result.next);
      }),
    };
    return actions;
  }, [model, settle]);

  const agentOptions = useMemo(
    () =>
      items
        .filter((item) => !disabled && !item.disabled && !disabledSet.has(item.value))
        .map((item) => ({ key: item.value, name: item.label ?? item.title })),
    [items, disabled, disabledSet],
  );

  useAgentControl(props.agentId, {
    component: "ChoiceCard",
    role: selection === "single" ? "radiogroup" : "group",
    name: props.label,
    value: value.join(","),
    state: { disabled },
    options: agentOptions,
    actions: agentActions,
  });

  const instance = useMemo<Instance>(
    () => ({
      style,
      label: props.label,
      hint: props.hint,
      variant,
      selection,
      size,
      disabled,
      disabledKeys: disabledSet,
      value,
      items,
      labels,
      toggle,
    }),
    [style, props.label, props.hint, variant, selection, size, disabled, disabledSet, value, items, labels, toggle],
  );
  const root = style("root");
  const body = props.items
    ? (
      <>
        <Label />
        <Hint />
        {items.map((item) => (
          <Item key={item.value} {...item} />
        ))}
      </>
    )
    : childItems.length > 0
      ? props.children
      : (
        <>
          <Label />
          <Hint />
        </>
      );

  return (
    <parts.Provider instance={instance}>
      <Semantics role="group" label={props.label} hint={props.hint} layout={{ ...root.layout, ...props.layout }} style={root.style}>
        {body}
      </Semantics>
    </parts.Provider>
  );
}

function isChoiceItem(child: ReactNode): child is ReactElement<ChoiceCardItemProps> {
  return isValidElement(child) && child.type === Item;
}

function itemOf(props: ChoiceCardItemProps): ChoiceCardItem {
  return {
    value: props.value,
    label: props.label,
    title: props.title,
    description: props.description,
    price: props.price,
    compareAt: props.compareAt,
    badge: props.badge,
    icon: props.icon,
    disabled: props.disabled,
    detail: props.detail,
  };
}

const Label = memo(function Label(props: TextSlotProps) {
  const { instance, part } = parts.usePart(props, "label");
  const { text, ...view } = instance.style(part);
  const spoken = props.children ?? instance.label;
  if (!spoken) return null;
  return (
    <Semantics accessibilityHidden {...view}>
      <Text {...text}>{spoken}</Text>
    </Semantics>
  );
});

const Hint = memo(function Hint(props: TextSlotProps) {
  const { instance, part } = parts.usePart(props, "hint");
  const { text, ...view } = instance.style(part);
  const spoken = props.children ?? instance.hint;
  if (!spoken) return null;
  return (
    <Semantics accessibilityHidden {...view}>
      <Text {...text}>{spoken}</Text>
    </Semantics>
  );
});

type ChoicePartName = "indicator" | "title" | "description" | "price" | "badge" | "icon" | "content";

const choicePartNames = new Map<unknown, ChoicePartName>();

function classifyChoiceChildren(children: ReactNode): {
  parts: ChoicePartName[];
  loose: ReactNode[];
  ordered: ReactNode[];
  content?: ReactElement;
} {
  const parts: ChoicePartName[] = [];
  const loose: ReactNode[] = [];
  const ordered: ReactNode[] = [];
  let content: ReactElement | undefined;
  for (const child of Children.toArray(children)) {
    if (!isValidElement(child)) {
      loose.push(child);
      ordered.push(child);
      continue;
    }
    const name = choicePartNames.get(child.type);
    if (!name) {
      loose.push(child);
      ordered.push(child);
      continue;
    }
    parts.push(name);
    if (name === "content") {
      content ??= child;
      continue;
    }
    ordered.push(child);
  }
  return { parts, loose, ordered, content };
}

const Item = memo(function Item(props: ChoiceCardItemProps) {
  const theme = useTheme();
  const { instance, part } = parts.usePart(props, "item");
  const item = itemOf(props);
  const index = Math.max(0, instance.items.findIndex((entry) => entry.value === item.value));
  const selected = instance.value.includes(item.value);
  const itemDisabled = instance.disabled || item.disabled === true || instance.disabledKeys.has(item.value);
  const spoken = choiceSpokenLabel(item, instance.labels);
  const position = choicePosition(index + 1, instance.items.length, selected, instance.labels);
  const model = useMemo<ItemModel>(
    () => ({ item, index, selected, disabled: itemDisabled }),
    [item, index, selected, itemDisabled],
  );
  const resolved = instance.style(part);
  const onActivate = (fromTouch: boolean) => {
    const result = instance.toggle(item.value, "user");
    if (fromTouch && shouldHapticSelection("user", result.status, result.changed)) selectionChanged();
  };
  const role = instance.selection === "single" ? "radio" : "checkbox";
  const classified = classifyChoiceChildren(props.children);
  const anatomy = choiceItemAnatomy({
    parts: classified.parts,
    looseCount: classified.loose.length,
    detail: item.detail,
  });

  return (
    <ItemContext.Provider value={model}>
      <View
        layout={resolved.layout}
        style={{
          ...resolved.style,
          opacity: itemDisabled ? theme.tokens.opacity.disabled : resolved.style?.opacity,
        }}
      >
        <AccentEdge selected={selected} radius={theme.tokens.radius.card} />
        <Semantics
          role={role}
          label={spoken}
          value={position}
          selected={role === "radio" ? selected : undefined}
          checked={role === "checkbox" ? (selected ? "checked" : "unchecked") : undefined}
          disabled={itemDisabled}
          onActivateWithOrigin={onActivate}
          layout={{ minHeight: theme.tokens.control.md }}
        >
          {anatomy.custom ? (
            <View layout={{ flexGrow: 1, flexDirection: "column", gap: theme.tokens.spacing.xxs }}>
              {classified.ordered}
            </View>
          ) : (
            <View layout={{ flexDirection: "row", alignItems: "center", gap: theme.tokens.spacing.md }}>
              <IconSlot />
              <View layout={{ flexGrow: 1, flexShrink: 1, gap: theme.tokens.spacing.xxs }}>
                <Title />
                <Description />
                <Price />
              </View>
              <Badge />
              <Indicator />
            </View>
          )}
        </Semantics>
        {anatomy.expanded === "part" ? classified.content : null}
        {anatomy.expanded === "detail" ? <Content /> : null}
        {anatomy.expanded === "loose" ? <Content>{classified.loose}</Content> : null}
      </View>
    </ItemContext.Provider>
  );
});

function AccentEdge({ selected, radius }: { selected: boolean; radius: number }) {
  const theme = useTheme();
  const ref = useRef<ViewRef>(null);
  const running = useRef<Animator | undefined>(undefined);
  const shown = useRef<boolean | undefined>(undefined);
  const duration = motionDuration(theme, "stateChange");
  const curve = motionCurve(theme.tokens.motion.easing.enter);
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view) return;
    const unchanged = shown.current === selected;
    shown.current = selected;
    if (unchanged && duration > 0) return;
    running.current?.stopAnimation(true);
    running.current = undefined;
    if (duration === 0 || unchanged) {
      view.opacity = selected ? 1 : 0;
      return;
    }
    const animator = view.animate(duration, curve, () => {
      view.opacity = selected ? 1 : 0;
    });
    running.current = animator;
    animator.startAnimation();
  }, [selected, duration, curve]);
  useLayoutEffect(() => () => running.current?.stopAnimation(true), []);
  return (
    <Semantics
      accessibilityHidden
      layout={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
    >
      <View
        ref={ref}
        isUserInteractionEnabled={false}
        layout={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderWidth: 2 }}
        style={{ borderColor: theme.tokens.colors.accent, cornerRadius: radius, opacity: 0 }}
      />
    </Semantics>
  );
}

const Indicator = memo(function Indicator(props: SlotProps) {
  const theme = useTheme();
  const { instance, part } = parts.usePart(props, "indicator");
  const model = useItem();
  const { text } = instance.style(part);
  const color = model.selected ? theme.tokens.colors.accentForeground : theme.tokens.colors.muted;
  return (
    <View
      layout={{
        width: 22,
        height: 22,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
      }}
      style={{
        background: model.selected ? theme.tokens.colors.accent : undefined,
        borderColor: model.selected ? theme.tokens.colors.accent : theme.tokens.colors.border,
        cornerRadius: 11,
      }}
    >
      <Pop selected={model.selected} spring="snappy" theme={theme}>
        <Icon symbol="checkmark" size={text?.fontSize ?? 12} color={color} />
      </Pop>
    </View>
  );
});

const Title = memo(function Title(props: TextSlotProps) {
  const { instance, part } = parts.usePart(props, "title");
  const model = useItem();
  const { text, ...view } = instance.style(part);
  return <Text {...view} {...text}>{props.children ?? model.item.title}</Text>;
});

const Description = memo(function Description(props: TextSlotProps) {
  const { instance, part } = parts.usePart(props, "description");
  const model = useItem();
  const value = props.children ?? model.item.description;
  const { text, ...view } = instance.style(part);
  if (!value) return null;
  return <Text {...view} {...text}>{value}</Text>;
});

const Price = memo(function Price(props: TextSlotProps) {
  const theme = useTheme();
  const { instance, part } = parts.usePart(props, "price");
  const model = useItem();
  const price = props.children ?? model.item.price;
  const compareAt = model.item.compareAt;
  const { text, ...view } = instance.style(part);
  if (!price && !compareAt) return null;
  const muted = textStyle(theme.tokens, "subheadline", theme.tokens.colors.muted);
  const strikeTop = muted.lineHeight / 2;
  return (
    <View {...view} layout={{ ...view.layout, flexDirection: "row", alignItems: "center", gap: theme.tokens.spacing.xs }}>
      {compareAt ? (
        <View layout={{ justifyContent: "center" }}>
          <Text {...muted}>{compareAt}</Text>
          <View
            isUserInteractionEnabled={false}
            layout={{ position: "absolute", left: 0, right: 0, top: strikeTop, height: 1 }}
            style={{ background: theme.tokens.colors.muted }}
          />
        </View>
      ) : null}
      {price ? <Text {...text}>{price}</Text> : null}
    </View>
  );
});

const Badge = memo(function Badge(props: TextSlotProps) {
  const { instance, part } = parts.usePart(props, "badge");
  const model = useItem();
  const value = props.children ?? model.item.badge;
  const { text, ...view } = instance.style(part);
  if (!value) return null;
  return (
    <View {...view}>
      <Text {...text}>{value}</Text>
    </View>
  );
});

const IconSlot = memo(function IconSlot(props: SlotProps) {
  const { instance, part } = parts.usePart(props, "icon");
  const model = useItem();
  const { text } = instance.style(part);
  if (!model.item.icon) return null;
  return <Icon symbol={model.item.icon} size={text?.fontSize ?? 20} color={text?.color} />;
});

const Content = memo(function Content(props: SlotProps) {
  const theme = useTheme();
  const { instance, part } = parts.usePart(props, "content");
  const model = useItem();
  const { text, ...view } = instance.style(part);
  const hasChildren = props.children != null && props.children !== false && props.children !== "";
  const source = choiceContentSource(hasChildren, model.item.detail);
  const value = source === "children" ? props.children : source === "detail" ? model.item.detail : null;
  if (value == null || value === "") return null;
  const expanded = model.selected;
  const body = typeof value === "string" ? <Text {...text}>{value}</Text> : value;
  return (
    <CollapsibleHost
      expanded={expanded}
      duration={motionDuration(theme, "disclosure")}
      layout={expanded ? { overflow: "hidden" } : { height: 0, overflow: "hidden" }}
    >
      <View {...view}>{body}</View>
    </CollapsibleHost>
  );
});

/** The check. Mounted even while hidden, so a later selection can spring instead of popping in from nothing. */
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
  const curve = motionCurve(theme.tokens.motion.easing.enter);
  const exit = motionDuration(theme, "exit");
  const springSpec = theme.tokens.motion.spring[spring];
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view) return;
    const seen = shown.current !== undefined;
    const unchanged = shown.current === selected;
    const motion = indicatorMotion({ reduced, selected, seen });
    shown.current = selected;
    if (unchanged && motion.kind !== "rest") return;
    running.current?.stopAnimation(true);
    running.current = undefined;
    const snap = () => {
      view.opacity = selected ? 1 : 0;
      view.setScale(1, 1, 1);
    };
    if (motion.kind === "rest" || unchanged) {
      snap();
      return;
    }
    if (motion.kind === "spring") {
      view.opacity = 0;
      view.setScale(motion.fromScale, motion.fromScale, 1);
      const animator = view.animateSpring(springSpec.duration, springSpec.dampingRatio, () => {
        view.opacity = 1;
        view.setScale(1, 1, 1);
      });
      running.current = animator;
      animator.startAnimation();
      return;
    }
    if (exit === 0) {
      snap();
      return;
    }
    const animator = view.animate(exit, curve, () => {
      view.opacity = 0;
      view.setScale(1, 1, 1);
    });
    running.current = animator;
    animator.startAnimation();
  }, [selected, reduced, springSpec.duration, springSpec.dampingRatio, curve, exit]);
  useLayoutEffect(() => () => running.current?.stopAnimation(true), []);
  return (
    <View ref={ref} isUserInteractionEnabled={false} style={{ opacity: 0 }}>
      {children}
    </View>
  );
}

choicePartNames.set(Indicator, "indicator");
choicePartNames.set(Title, "title");
choicePartNames.set(Description, "description");
choicePartNames.set(Price, "price");
choicePartNames.set(Badge, "badge");
choicePartNames.set(IconSlot, "icon");
choicePartNames.set(Content, "content");

export const ChoiceCard = { Root, Label, Hint, Item, Indicator, Title, Description, Price, Badge, Icon: IconSlot, Content };
