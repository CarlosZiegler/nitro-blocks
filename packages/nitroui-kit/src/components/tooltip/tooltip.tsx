import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { processColor, Text, View, useRootContext } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { activate, useStableCallback, type ActionSource, type Controller } from "../../core";
import { useSettleChange } from "../../core/use-settle-change";
import { useValueSnapshot } from "../../core/value-store";
import { impact } from "../../native/actions/haptics";
import { FloatingPanelHost, floatingMotion, type FloatingGeometry, type FloatingSide } from "../../native/presentation/floating-panel";
import { createOverlayController } from "../../native/presentation/overlay-controller";
import { Semantics } from "../../native/semantics";
import { SemanticsAugmentProvider } from "../../native/semantics/augment";
import { createParts, usePartStyles, useShallowStable, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { textStyle, useTheme } from "../../theme";
import type { NativeTooltipAnchor } from "./NativeTooltipAnchor.nitro";
import { TooltipAnchorHost } from "./native-tooltip-anchor";
import {
  createTooltipIntent,
  defaultTooltipTiming,
  tooltipPrimitive,
  withReason,
  type TooltipActions,
  type TooltipChangeDetails,
  type TooltipChangeReason,
  type TooltipState,
  type TooltipVariant,
} from "./primitive";

export type TooltipPart = (typeof tooltipPrimitive.parts)[number];
export type TooltipPlacement = FloatingSide;
export type TooltipSize = "md";
export type TooltipStyles = PartStyles<TooltipPart, TooltipVariant, TooltipSize, TooltipState>;

export type TooltipProps = {
  /** The tooltip's text. It is also added to the spoken hint of the control inside. */
  content: string;
  /** A rich tooltip's heading. */
  title?: string;
  variant?: TooltipVariant;
  /** A rich tooltip's action, e.g. "Learn more". */
  actionLabel?: string;
  onAction?(details: TooltipChangeDetails): void;
  /** The preferred side. The tooltip flips when that side lacks room. Defaults to `top`. */
  placement?: TooltipPlacement;
  /** Draw an arrow that points at the control. Defaults to `true`. */
  arrow?: boolean;
  /** Milliseconds before hover or focus reveals it. Defaults to 500. */
  delay?: number;
  /** Milliseconds before it hides after the pointer leaves or focus moves on. Defaults to 150. */
  closeDelay?: number;
  /** Milliseconds a plain tooltip stays after a long press ends. Defaults to 1500. */
  touchDuration?: number;
  /** Seconds a finger rests on the control before the tooltip shows. Defaults to 0.5. */
  longPressDuration?: number;
  /** Which interactions reveal it. All default to `true`. */
  revealOnLongPress?: boolean;
  revealOnHover?: boolean;
  revealOnFocus?: boolean;
  /** A light tap when a long press reveals it. Defaults to `true`. */
  haptics?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  disabled?: boolean;
  onOpenChange?(open: boolean, details: TooltipChangeDetails): void;
  styles?: TooltipStyles;
  api?: Controller<TooltipActions>;
  agentId?: string;
  /** Custom bubble content built from `Tooltip.Title`, `Tooltip.Text` and `Tooltip.Action`. */
  contentSlot?: ReactNode;
  /** The control the tooltip describes. */
  children: ReactNode;
};

type Instance = {
  props: TooltipProps;
  variant: TooltipVariant;
  api: TooltipActions;
  style: PartStyleResolver<TooltipPart>;
  runAction(source: ActionSource): void;
};

const parts = createParts<TooltipPart, Instance>("Tooltip");
const widths: Record<TooltipVariant, number> = { plain: 240, rich: 300 };

const defaults: TooltipStyles = {
  trigger: () => ({ layout: { alignSelf: "flex-start" } }),
  content: ({ tokens, variant }) => variant === "plain"
    ? { layout: { paddingHorizontal: tokens.spacing.sm, paddingVertical: tokens.spacing.xs + 2 } }
    : { layout: { padding: tokens.spacing.md, gap: tokens.spacing.xs } },
  title: ({ tokens }) => ({ text: { ...textStyle(tokens, "subheadline", tokens.colors.overlayForeground), fontWeight: "semibold" } }),
  text: ({ tokens, variant }) => ({
    text: variant === "plain"
      ? textStyle(tokens, "footnote", tokens.colors.background)
      : textStyle(tokens, "footnote", tokens.colors.muted),
  }),
  action: ({ tokens }) => ({
    layout: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start", marginTop: tokens.spacing.xxs },
    text: { ...textStyle(tokens, "subheadline", tokens.colors.link), fontWeight: "semibold" },
  }),
};

export function useTooltipPart(props: PartProps<TooltipPart>, defaultPart: TooltipPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function useTooltip(props: TooltipProps) {
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const settle = useSettleChange();
  const reason = useRef<TooltipChangeReason | undefined>(undefined);
  const touch = useRef(false);
  const [controller] = useState(() => createOverlayController(
    () => ({
      ...latest.current,
      onOpenChange: (open: boolean, details) => latest.current.onOpenChange?.(open, withReason(details, reason.current)),
    }),
    settle,
    () => { if (touch.current && latest.current.haptics !== false) impact("light"); },
  ));
  useLayoutEffect(() => controller.mount(), [controller]);
  const local = useValueSnapshot(controller.snapshot);
  const visible = props.open ?? local;

  const change = useStableCallback((open: boolean, why: TooltipChangeReason | undefined, source: ActionSource) => {
    reason.current = why;
    touch.current = why === "long-press" && source === "user";
    try {
      return open ? controller.open(source) : controller.close(source);
    } finally {
      reason.current = undefined;
      touch.current = false;
    }
  });
  const [intent] = useState(() => createTooltipIntent(
    () => {
      const current = latest.current;
      return {
        delay: current.delay ?? defaultTooltipTiming.delay,
        closeDelay: current.closeDelay ?? defaultTooltipTiming.closeDelay,
        touchDuration: current.touchDuration ?? defaultTooltipTiming.touchDuration,
        persistent: (current.variant ?? "plain") === "rich",
      };
    },
    (why) => { change(true, why, "user"); },
    (why) => { change(false, why, "user"); },
  ));
  useLayoutEffect(() => intent.sync(visible), [intent, visible]);
  useLayoutEffect(() => () => intent.dispose(), [intent]);

  const api = useMemo<TooltipActions>(() => ({
    open: (source = "api") => change(true, undefined, source),
    close: (source = "api") => change(false, undefined, source),
  }), [change]);
  useLayoutEffect(() => props.api?.attach(api), [props.api, api]);

  const runAction = useStableCallback((source: ActionSource) => {
    const status = activate(!!latest.current.disabled, source, latest.current.onAction &&
      ((details) => latest.current.onAction?.(withReason(details, "action"))));
    if (status === "accepted") change(false, "action", source);
  });
  return { visible, intent, api, change, settle, read: controller.read, runAction };
}

function Root(props: TooltipProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const variant = props.variant ?? "plain";
  const viewportHeight = useRootContext().view.getFrame().height;
  const { visible, intent, api, change, settle, read, runAction } = useTooltip(props);
  const [anchor, setAnchor] = useState<NativeTooltipAnchor | undefined>();
  const bindAnchor = useStableCallback((view: NativeTooltipAnchor | null) => setAnchor(view ?? undefined));
  const [geometry, setGeometry] = useState<FloatingGeometry | undefined>();
  const state = { open: visible, disabled: !!props.disabled, variant };
  const { style } = usePartStyles<TooltipPart, TooltipVariant, TooltipSize, TooltipState>(
    tokens, variant, "md", state, defaults, props.styles,
  );
  const instance = useShallowStable({ props: useShallowStable(props), variant, api, style, runAction });

  const disabled = !!props.disabled;
  const augment = useMemo(() => ({ hint: [props.title, props.content].filter(Boolean).join(". ") }), [props.title, props.content]);
  const onLongPress = useStableCallback(() => { if (!disabled) intent.longPress(); });
  const onLongPressEnd = useStableCallback(() => intent.longPressEnd());
  const onHoverChange = useStableCallback((inside: boolean) => { if (!disabled || !inside) intent.hoverChange(inside); });
  const onFocusChange = useStableCallback((focused: boolean) => { if (!disabled || !focused) intent.focusChange(focused); });
  const onDismiss = useStableCallback((why: string) => {
    const reason = why === "escape" ? "escape" : "overlay";
    if (intent.showing) intent.dismiss(reason);
    else change(false, reason, "user");
  });
  const onGeometry = useStableCallback((next: FloatingGeometry) => setGeometry(next));
  useLayoutEffect(() => { if (!visible) setGeometry(undefined); }, [visible]);

  const trigger = style("trigger");
  const plain = variant === "plain";
  const fill = plain ? tokens.colors.foreground : tokens.colors.overlay;
  useAgentControl(props.agentId, {
    component: "Tooltip",
    role: "tooltip",
    name: props.content,
    text: props.title,
    value: visible,
    state: { disabled },
    actions: {
      open: action(noArgs, (_, source) => settle(api.open(source), true, read)),
      close: action(noArgs, (_, source) => settle(api.close(source), false, read)),
    },
  });

  return (
    <parts.Provider instance={instance}>
      <SemanticsAugmentProvider value={disabled ? undefined : augment}>
        <TooltipAnchorHost
          ref={bindAnchor}
          layout={trigger.layout}
          style={trigger.style}
          longPress={props.revealOnLongPress !== false}
          longPressDuration={props.longPressDuration ?? 0.5}
          hover={props.revealOnHover !== false}
          focus={props.revealOnFocus !== false}
          onLongPress={onLongPress}
          onLongPressEnd={onLongPressEnd}
          onHoverChange={onHoverChange}
          onFocusChange={onFocusChange}
        >
          {props.children}
        </TooltipAnchorHost>
      </SemanticsAugmentProvider>
      {/* Give the bubble room to measure independently of the trigger's layout. */}
      <View
        isUserInteractionEnabled={false}
        layout={{ position: "absolute", left: 0, top: 0, width: widths[variant], height: viewportHeight }}
      >
        <FloatingPanelHost
          open={visible && !!anchor}
          ready={geometry !== undefined}
          anchor={anchor}
          placement={props.placement ?? "top"}
          offset={plain ? 6 : 8}
          arrowSize={props.arrow === false ? 0 : plain ? 6 : 8}
          fillColor={processColor(fill)}
          strokeColor={plain ? undefined : processColor(tokens.colors.border)}
          bubbleRadius={plain ? tokens.radius.sm : tokens.radius.md}
          shadow={!plain}
          interactive={!plain}
          dismissOnOutsidePress
          accessibilityHidden={plain}
          label={props.title ?? props.content}
          motion={floatingMotion(tokens, theme.reducedMotion, "tooltip")}
          onGeometry={onGeometry}
          onDismiss={onDismiss}
          layout={{ position: "absolute", left: 0, top: 0, maxWidth: widths[variant] }}
        >
          <Content>{props.contentSlot}</Content>
        </FloatingPanelHost>
      </View>
    </parts.Provider>
  );
}

const Content = memo(function Content({ children, ...partProps }: PartProps<TooltipPart> & { children?: ReactNode }) {
  const { instance } = parts.usePart(partProps, "content");
  const { layout, style } = useTooltipPart(partProps, "content");
  const { props, variant } = instance;
  return (
    <View layout={layout} style={style}>
      {children ?? (variant === "plain" ? <TooltipText /> : (
        <>
          {props.title && <Title />}
          <TooltipText />
          {props.actionLabel && <Action />}
        </>
      ))}
    </View>
  );
});

type TextPartProps = PartProps<TooltipPart> & { children?: string };

function Title({ children, ...props }: TextPartProps) {
  const { instance } = parts.usePart(props, "title");
  const { text, ...view } = useTooltipPart(props, "title");
  const label = children ?? instance.props.title;
  return label ? <Semantics role="text" heading label={label} {...view}><Text {...text}>{label}</Text></Semantics> : null;
}

function TooltipText({ children, ...props }: TextPartProps) {
  const { instance } = parts.usePart(props, "text");
  const { text, ...view } = useTooltipPart(props, "text");
  return <Text {...view} {...text}>{children ?? instance.props.content}</Text>;
}

function Action({ children, ...props }: TextPartProps) {
  const { instance } = parts.usePart(props, "action");
  const { text, ...view } = useTooltipPart(props, "action");
  const activateAction = useStableCallback(() => instance.runAction("user"));
  const label = children ?? instance.props.actionLabel;
  if (!label) return null;
  return (
    <Semantics role="button" label={label} disabled={!!instance.props.disabled} onActivate={activateAction} {...view}>
      <Text {...text}>{label}</Text>
    </Semantics>
  );
}

export const Tooltip = { Root, Content, Title, Text: TooltipText, Action };
