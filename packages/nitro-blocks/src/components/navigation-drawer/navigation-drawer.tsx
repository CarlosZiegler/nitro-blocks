import { memo, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { processColor, ScrollView, ScrollViewContent, Text, useRootContext, useSafeAreaInsets, View } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type ActionDetails, type ActionSource, type ChangeStatus, type Controller } from "../../core";
import { useSettleChange } from "../../core/use-settle-change";
import { createValueStore, useValueSnapshot } from "../../core/value-store";
import { selectionChanged } from "../../native/actions/haptics";
import { Icon } from "../../native/icon";
import { createOverlayController } from "../../native/presentation/overlay-controller";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, useShallowStable, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { textStyle, useTheme, type ResolvedThemeTokens } from "../../theme";
import { IconButton } from "../icon-button";
import type { DrawerMotion, DrawerSide } from "./NativeDrawer.nitro";
import { DrawerHost, DrawerPanelHost } from "./native-drawer";
import {
  canSelectItem,
  closesOnSelect,
  drawerRequestReason,
  groupDrawerItems,
  navigationDrawerPrimitive,
  resolveDrawerMode,
  withDrawerReason,
  type NavigationDrawerActions,
  type NavigationDrawerChangeDetails,
  type NavigationDrawerChangeReason,
  type NavigationDrawerItem,
  type NavigationDrawerMode,
  type NavigationDrawerState,
} from "./primitive";

export type NavigationDrawerPart = (typeof navigationDrawerPrimitive.parts)[number];
export type NavigationDrawerVariant = "standard";
export type NavigationDrawerSize = "md";
export type NavigationDrawerStyles = PartStyles<NavigationDrawerPart, NavigationDrawerVariant, NavigationDrawerSize, NavigationDrawerState>;
export type NavigationDrawerSide = DrawerSide;

export type NavigationDrawerProps = {
  /** The spoken name of the navigation panel, e.g. "Mailboxes". */
  label: string;
  items?: readonly NavigationDrawerItem[];
  /** The selected item's key. */
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?(key: string, details: ActionDetails): void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?(open: boolean, details: NavigationDrawerChangeDetails): void;
  /** Defaults to `auto`: modal on compact widths, permanent from `wideBreakpoint` on. */
  mode?: NavigationDrawerMode;
  /** Points. Defaults to 840. */
  wideBreakpoint?: number;
  /** The edge the panel opens from. `start` follows the layout direction. Defaults to `start`. */
  side?: NavigationDrawerSide;
  /** Points. Defaults to 304, and never more than the screen minus 56. */
  width?: number;
  /** An edge swipe opens a modal drawer. Defaults to `true`. */
  swipeToOpen?: boolean;
  /** Width of the edge area that starts the swipe, in points. Defaults to 24. */
  edgeWidth?: number;
  /** A drag toward the edge closes a modal drawer. Defaults to `true`. */
  swipeToClose?: boolean;
  /** What a modal drawer draws behind the panel. Defaults to `dim`, the theme's `backdrop`. */
  overlay?: "dim" | "none";
  /** From 0 to 1, the backdrop color's opacity. Defaults to the token's own alpha. */
  overlayOpacity?: number;
  /** A press on the scrim closes a modal drawer. Defaults to `true`. */
  dismissOnOverlayPress?: boolean;
  /** Close after an item is chosen. Defaults to `true` for a modal drawer. */
  closeOnSelect?: boolean;
  disabled?: boolean;
  /** Above the items, e.g. the account. */
  header?: ReactNode;
  /** Below the items. */
  footer?: ReactNode;
  /** Replaces the default panel content (header, sections, items, footer). */
  panel?: ReactNode;
  /** Pad the panel by the screen's safe area. Turn it off for a drawer inside a smaller region. Defaults to `true`. */
  safeArea?: boolean;
  styles?: NavigationDrawerStyles;
  api?: Controller<NavigationDrawerActions>;
  agentId?: string;
  /** The screen the drawer navigates. */
  children?: ReactNode;
};

type Instance = {
  props: NavigationDrawerProps;
  state: NavigationDrawerState;
  api: NavigationDrawerActions;
  trigger(): void;
  style: PartStyleResolver<NavigationDrawerPart>;
  tokens: ResolvedThemeTokens;
};

const parts = createParts<NavigationDrawerPart, Instance>("NavigationDrawer");

const defaults: NavigationDrawerStyles = {
  root: () => ({ layout: { flex: 1 } }),
  content: () => ({ layout: { flex: 1 } }),
  panel: ({ tokens, state }) => ({
    style: {
      background: tokens.colors.surface,
      ...(state.mode === "permanent" ? {} : { cornerRadius: tokens.radius.lg }),
    },
  }),
  header: ({ tokens }) => ({ layout: { paddingHorizontal: tokens.spacing.md, paddingVertical: tokens.spacing.md } }),
  section: ({ tokens }) => ({ layout: { paddingHorizontal: tokens.spacing.sm, paddingBottom: tokens.spacing.sm, gap: 2 } }),
  sectionTitle: ({ tokens }) => ({
    layout: { paddingHorizontal: tokens.spacing.md, paddingTop: tokens.spacing.md, paddingBottom: tokens.spacing.xs, minHeight: 36, justifyContent: "center" },
    text: { ...textStyle(tokens, "footnote", tokens.colors.muted), fontWeight: "semibold" },
  }),
  item: ({ tokens }) => ({
    layout: {
      flexDirection: "row", alignItems: "center", gap: tokens.spacing.md,
      minHeight: 52, paddingHorizontal: tokens.spacing.md,
    },
    style: { cornerRadius: 26 },
  }),
  itemIcon: ({ tokens }) => ({ layout: { width: 24, alignItems: "center" }, text: { color: tokens.colors.muted } }),
  itemLabel: ({ tokens }) => ({ layout: { flex: 1 }, text: { ...textStyle(tokens, "body", tokens.colors.foreground), numberOfLines: 1 } }),
  itemBadge: ({ tokens }) => ({ text: { ...textStyle(tokens, "subheadline", tokens.colors.muted), numberOfLines: 1 } }),
  trigger: () => ({}),
};

export function useNavigationDrawerPart(props: PartProps<NavigationDrawerPart>, defaultPart: NavigationDrawerPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function useViewportWidth() {
  const viewport = useRootContext();
  const { getWidth, subscribe } = useMemo(() => ({
    getWidth: () => viewport.view.getFrame().width,
    subscribe: (update: () => void) => viewport.addOnSizeChangedListener(update).remove,
  }), [viewport]);
  return useSyncExternalStore(subscribe, getWidth);
}

/** The theme's backdrop color at `opacity`, or its own alpha. */
function scrimColor(backdrop: string, opacity: number | undefined) {
  const match = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(backdrop);
  if (!match) return processColor(backdrop);
  const own = match[2] === undefined ? 0.4 : Number.parseInt(match[2], 16) / 255;
  const alpha = opacity === undefined || !Number.isFinite(opacity) ? own : Math.min(1, Math.max(0, opacity));
  return processColor(`#${match[1]}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`);
}

export function drawerMotion(tokens: ResolvedThemeTokens, reduced: boolean): DrawerMotion {
  const { spring, duration } = tokens.motion;
  return {
    enterDuration: spring.snappy.duration,
    enterDampingRatio: spring.snappy.dampingRatio,
    // The exit is shorter and critically damped: a closing panel should never linger.
    exitDuration: Math.max(duration.exit, spring.snappy.duration * 0.8),
    reduced,
  };
}

function useNavigationDrawer(props: NavigationDrawerProps, mode: NavigationDrawerState["mode"]) {
  const latest = useRef(props);
  const modeRef = useRef(mode);
  useLayoutEffect(() => {
    latest.current = props;
    modeRef.current = mode;
  });
  const settle = useSettleChange();
  const reason = useRef<NavigationDrawerChangeReason | undefined>(undefined);
  const [visibility] = useState(() => createOverlayController(
    () => ({
      open: latest.current.open,
      defaultOpen: latest.current.defaultOpen,
      disabled: latest.current.disabled,
      onOpenChange: (open: boolean, details) => latest.current.onOpenChange?.(open, withDrawerReason(details, reason.current)),
    }),
    settle,
    // The trigger is a button, which already gives touch feedback.
    () => {},
  ));
  const [selection] = useState(() => createValueStore<string | null>(() => ({
    value: latest.current.value,
    defaultValue: latest.current.defaultValue,
    disabled: latest.current.disabled,
    onValueChange: (key, details) => { if (key !== null) latest.current.onValueChange?.(key, details); },
  }), null));
  useLayoutEffect(() => visibility.mount(), [visibility]);
  const localOpen = useValueSnapshot(visibility.snapshot);
  const localValue = useValueSnapshot(selection.snapshot);
  const open = mode === "permanent" || (props.open ?? localOpen);
  const value = props.value === undefined ? localValue : props.value;

  const change = useStableCallback((next: boolean, why: NavigationDrawerChangeReason | undefined, source: ActionSource): ChangeStatus => {
    if (modeRef.current === "permanent") return next ? "accepted" : "unavailable";
    reason.current = why;
    try {
      return next ? visibility.open(source) : visibility.close(source);
    } finally {
      reason.current = undefined;
    }
  });
  const select = useStableCallback((key: string, source: ActionSource): ChangeStatus => {
    const current = latest.current;
    const gate = canSelectItem(current.items ?? [], key, !!current.disabled);
    if (gate !== "accepted") return gate;
    const previous = selection.get();
    const status = selection.change(key, source);
    if (status === "accepted" || status === "requested") {
      if (source === "user" && previous !== key) selectionChanged();
      if (closesOnSelect(modeRef.current, current.closeOnSelect) && visibility.read()) change(false, "select", source);
    }
    return status;
  });
  const api = useMemo<NavigationDrawerActions>(() => ({
    open: (source = "api") => change(true, undefined, source),
    close: (source = "api") => change(false, undefined, source),
    toggle: (source = "api") => change(!visibility.read(), undefined, source),
    select: (key, source = "api") => select(key, source),
  }), [change, select, visibility]);
  useLayoutEffect(() => props.api?.attach(api), [props.api, api]);
  return { open, value, api, change, select, settle, readOpen: visibility.read, readValue: selection.get };
}

function Root(props: NavigationDrawerProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const viewport = useViewportWidth();
  const mode = resolveDrawerMode(props.mode, viewport, props.wideBreakpoint);
  const { open, value, api, change, settle, readOpen, readValue } = useNavigationDrawer(props, mode);
  const [right, setRight] = useState(false);
  const [revision, setRevision] = useState(0);
  const width = Math.max(0, Math.min(props.width ?? 304, viewport > 0 ? viewport - 56 : Number.POSITIVE_INFINITY));
  const state: NavigationDrawerState = { open, mode, disabled: !!props.disabled, value };
  const { style, context } = usePartStyles<NavigationDrawerPart, NavigationDrawerVariant, NavigationDrawerSize, NavigationDrawerState>(
    tokens, "standard", "md", state, defaults, props.styles,
  );
  const trigger = useStableCallback(() => { change(!readOpen(), "trigger", "user"); });
  const instance = useShallowStable({ props: useShallowStable(props), state: context.state, api, trigger, style, tokens });

  const onOpenRequest = useStableCallback((next: boolean, why: string) => {
    const status = change(next, drawerRequestReason(why), "user");
    const restore = () => setRevision((count) => count + 1);
    if (status === "requested") void settle(status, next, readOpen).then((result) => { if (result !== "accepted") restore(); });
    else if (status !== "accepted") restore();
  });
  const onEdge = useStableCallback((isRight: boolean) => setRight(isRight));

  const items = props.items;
  const agentOptions = useMemo(
    () => items?.filter((item) => !item.disabled).map(({ key, label }) => ({ key, name: label })),
    [items],
  );
  useAgentControl(props.agentId, {
    component: "NavigationDrawer",
    role: "navigation",
    name: props.label,
    value,
    state: { disabled: !!props.disabled, selected: open },
    options: agentOptions,
    actions: {
      open: action(noArgs, (_, source) => settle(api.open(source), true, readOpen)),
      close: action(noArgs, (_, source) => settle(api.close(source), false, readOpen)),
      select: action((key): key is string => typeof key === "string", (key, source) => settle(api.select(key, source), key, readValue)),
    },
  });

  const beside = mode === "permanent" || (mode === "dismissible" && open);
  const root = style("root");
  const inset = beside ? width : 0;
  return (
    <parts.Provider instance={instance}>
      <DrawerHost
        open={open}
        mode={mode}
        side={props.side ?? "start"}
        swipeToOpen={props.swipeToOpen !== false && !props.disabled}
        edgeWidth={props.edgeWidth ?? 24}
        swipeToClose={props.swipeToClose !== false}
        scrimColor={props.overlay === "none" ? undefined : scrimColor(tokens.colors.backdrop, props.overlayOpacity)}
        dismissOnScrimPress={props.dismissOnOverlayPress !== false}
        label={props.label}
        motion={drawerMotion(tokens, theme.reducedMotion)}
        revision={revision}
        onOpenRequest={onOpenRequest}
        onEdge={onEdge}
        layout={{ ...root.layout, ...(right ? { paddingRight: inset } : { paddingLeft: inset }) }}
        style={root.style}
      >
        <Content>{props.children}</Content>
        <Panel width={width} right={right} />
      </DrawerHost>
    </parts.Provider>
  );
}

const Content = memo(function Content({ children, ...partProps }: PartProps<NavigationDrawerPart> & { children?: ReactNode }) {
  const { layout, style } = useNavigationDrawerPart(partProps, "content");
  return <View layout={layout} style={style}>{children}</View>;
});

const Panel = memo(function Panel({ width, right }: { width: number; right: boolean }) {
  const { instance } = parts.usePart({}, "panel");
  const { props, state, tokens } = instance;
  const screenInsets = useSafeAreaInsets();
  const insets = props.safeArea === false ? { top: 0, bottom: 0 } : screenInsets;
  const { layout, style } = instance.style("panel");
  const sections = useMemo(() => groupDrawerItems(props.items ?? []), [props.items]);
  // The rounded corners face the content; the edge side stays square.
  const corners = right ? ["topLeft", "bottomLeft"] as const : ["topRight", "bottomRight"] as const;
  return (
    <DrawerPanelHost
      layout={{ position: "absolute", top: 0, bottom: 0, left: 0, width, ...layout }}
      style={{
        ...style,
        maskedCorners: style?.cornerRadius ? [...corners] : undefined,
        ...(state.mode === "permanent" && { borderWidth: undefined }),
      }}
    >
      {state.mode === "permanent" && (
        <View
          isUserInteractionEnabled={false}
          layout={{ position: "absolute", top: 0, bottom: 0, width: 1, ...(right ? { left: 0 } : { right: 0 }) }}
          style={{ background: tokens.colors.separator }}
        />
      )}
      <Semantics role="group" label={props.label} layout={{ flex: 1 }}>
        <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
          <ScrollViewContent layout={{ paddingTop: insets.top + tokens.spacing.sm, paddingBottom: insets.bottom + tokens.spacing.lg }}>
            {props.panel ?? (
              <>
                {props.header && <Header>{props.header}</Header>}
                {sections.map((section, index) => (
                  <Section key={section.title ?? `untitled-${index}`} title={section.title}>
                    {section.items.map((item) => <Item key={item.key} item={item} />)}
                  </Section>
                ))}
                {props.footer && <Header>{props.footer}</Header>}
              </>
            )}
          </ScrollViewContent>
        </ScrollView>
      </Semantics>
    </DrawerPanelHost>
  );
});

function Header({ children, ...props }: PartProps<NavigationDrawerPart> & { children?: ReactNode }) {
  const { layout, style } = useNavigationDrawerPart(props, "header");
  return <View layout={layout} style={style}>{children}</View>;
}

function Section({ title, children, ...props }: PartProps<NavigationDrawerPart> & { title?: string; children?: ReactNode }) {
  const { layout, style } = useNavigationDrawerPart(props, "section");
  const heading = useNavigationDrawerPart({}, "sectionTitle");
  return (
    <View layout={layout} style={style}>
      {title && (
        <Semantics role="text" heading label={title} layout={heading.layout} style={heading.style}>
          <Text {...heading.text}>{title}</Text>
        </Semantics>
      )}
      {children}
    </View>
  );
}

const Item = memo(function Item({ item, children, ...props }: PartProps<NavigationDrawerPart> & {
  item: NavigationDrawerItem;
  children?: ReactNode;
}) {
  const { instance } = parts.usePart(props, "item");
  const { state, tokens, api } = instance;
  const selected = state.value === item.key;
  const disabled = state.disabled || !!item.disabled;
  const { layout, style } = instance.style("item");
  const icon = instance.style("itemIcon");
  const label = instance.style("itemLabel");
  const badge = instance.style("itemBadge");
  const activate = useStableCallback(() => { api.select(item.key, "user"); });
  const foreground = selected ? tokens.colors.accentSoftForeground : undefined;
  const badgeText = item.badge === undefined ? undefined : String(item.badge);
  return (
    <Semantics
      role="button"
      label={item.label}
      value={badgeText === undefined ? undefined : item.badgeLabel ?? badgeText}
      selected={selected}
      disabled={disabled}
      onActivate={activate}
      layout={layout}
      style={{
        ...style,
        background: selected ? tokens.colors.accentSoft : undefined,
        opacity: disabled ? tokens.opacity.disabled : 1,
      }}
    >
      {children ?? (
        <>
          {item.icon && (
            <View isUserInteractionEnabled={false} layout={icon.layout}>
              <Icon symbol={item.icon} size={20} color={foreground ?? icon.text?.color} />
            </View>
          )}
          <Text {...label.text} {...(selected && { color: foreground, fontWeight: "semibold" as const })} layout={label.layout}>
            {item.label}
          </Text>
          {badgeText !== undefined && (
            <Text {...badge.text} {...(selected && { color: foreground })} layout={badge.layout}>{badgeText}</Text>
          )}
        </>
      )}
    </Semantics>
  );
});

/** The menu button that opens the drawer. It hides while the drawer is permanent. */
function Trigger({ label, ...props }: PartProps<NavigationDrawerPart> & { label: string }) {
  const { instance } = parts.usePart(props, "trigger");
  const { state } = instance;
  const { layout } = instance.style("trigger");
  if (state.mode === "permanent") return null;
  return (
    <IconButton.Root
      label={label}
      icon="line.3.horizontal"
      variant="ghost"
      disabled={state.disabled}
      layout={layout}
      onPress={instance.trigger}
    />
  );
}

export const NavigationDrawer = { Root, Content, Header, Section, Item, Trigger };
