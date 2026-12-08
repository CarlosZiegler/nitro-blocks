import {
  createContext,
  memo,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform } from "nitro-ui-core";
import { processColor, View, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl, type AgentAction } from "../../agent";
import { useStableCallback, type ActionSource, type Controller } from "../../core";
import type {
  NativeSwipeAction,
  NativeSwipeActions,
} from "../../native/collections/NativeSwipeActions.nitro";
import { SwipeActionsHost } from "../../native/collections/swipe-actions-host";
import { useNativeValue } from "../../native/selection/use-native-value";
import {
  createParts,
  usePartStyles,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import {
  motionDuration,
  reducedMotionFor,
  textStyle,
  useTheme,
  type ResolvedThemeTokens,
} from "../../theme";
import {
  createSwipeActionsModel,
  createSwipeGroupCoordinator,
  resolveSwipeAction,
  resolveSwipeActionTone,
  shouldCloseAction,
  shouldCollapseAction,
  swipeActionsPrimitive,
  type SwipeAction,
  type SwipeActionTone,
  type SwipeActionTrigger,
  type SwipeActionsActions,
  type SwipeActionsGroupActions,
  type SwipeActionsOptions,
  type SwipeActionsSize,
  type SwipeActionsState,
  type SwipeActionsVariant,
  type SwipeEdge,
  type SwipeGroupCoordinator,
} from "./primitive";

export type SwipeActionsPart = (typeof swipeActionsPrimitive.parts)[number];
export type SwipeActionsStyles = PartStyles<
  SwipeActionsPart,
  SwipeActionsVariant,
  SwipeActionsSize,
  SwipeActionsState
>;
type SwipeActionsContext = StyleContext<
  SwipeActionsVariant,
  SwipeActionsSize,
  SwipeActionsState
>;

export type SwipeActionsGroupProps = {
  /** Shared coordinator identifier passed to nested rows. Defaults to a unique instance id. */
  groupId?: string;
  /** Imperative controller exposing `closeAll()`. */
  api?: Controller<SwipeActionsGroupActions>;
  children?: ReactNode;
};

export type SwipeActionsProps = Pick<SharedViewProps, "layout"> &
  SwipeActionsOptions & {
    /** Required accessible name describing the row (used for VoiceOver/TalkBack and agent registry). */
    label: string;
    /** Optional explicit group coordinator id (defaults to nearest `SwipeActions.Group` or `"default"`). */
    groupId?: string;
    /** Visual style of action tiles: `"filled"` (solid intent fill) or `"soft"` (tinted fill). */
    variant?: SwipeActionsVariant;
    /** Action tile sizing (`sm` 68 pt, `md` 76 pt, `lg` 88 pt). */
    size?: SwipeActionsSize;
    /** Explicit width per action tile in points/dp. Overrides the size default. */
    actionWidth?: number;
    /** Localized accessibility label for the ellipsis button. Defaults to "More actions". */
    overflowLabel?: string;
    /** Allow full-swipe past threshold to trigger `leading[0]` with a threshold haptic. Defaults to `true`. */
    fullSwipeLeading?: boolean;
    /** Allow full-swipe past threshold to trigger `trailing[0]` with a threshold haptic. Defaults to `true`. */
    fullSwipeTrailing?: boolean;
    /** Fraction of row width (0.35..0.9) where full-swipe arms. Defaults to `0.55`. */
    fullSwipeThreshold?: number;
    /** Automatically close an open row when an enclosing scroll view scrolls. Defaults to `true`. */
    closeOnScroll?: boolean;
    /** Reduce motion override for this row (combines with `theme.reducedMotion`). */
    reducedMotion?: boolean;
    /** Per-part style overrides. */
    styles?: SwipeActionsStyles;
    /** Imperative controller created with `swipeActionsPrimitive.createApi()`. */
    api?: Controller<SwipeActionsActions>;
    /** Stable agent identity when rendered in recyclable list rows. */
    agentId?: string;
    /** The wrapped row content (e.g., `ListRow.Root` or a custom row view). */
    children?: ReactNode;
  };

type GroupContextValue = {
  groupId: string;
  coordinator: SwipeGroupCoordinator;
};

const GroupContext = createContext<GroupContextValue | undefined>(undefined);

type Instance = {
  context: SwipeActionsContext;
  style: PartStyleResolver<SwipeActionsPart>;
};

const parts = createParts<SwipeActionsPart, Instance>("SwipeActions");

const actionWidths: Record<SwipeActionsSize, number> = {
  sm: 68,
  md: 76,
  lg: 88,
};

const defaults: SwipeActionsStyles = {
  root: () => ({}),
  content: () => ({}),
  action: ({ size }) => ({
    layout: { width: actionWidths[size] },
  }),
  actionLabel: ({ tokens, size }) => ({
    text: textStyle(tokens, size === "sm" ? "caption1" : "footnote"),
  }),
  actionIcon: () => ({}),
};

export function useSwipeActionsPart(
  props: PartProps<SwipeActionsPart>,
  defaultPart: SwipeActionsPart,
) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function resolveToneColors(
  tokens: ResolvedThemeTokens,
  variant: SwipeActionsVariant,
  tone: SwipeActionTone,
): { bg: string; fg: string } {
  const { colors } = tokens;
  if (variant === "soft") {
    switch (tone) {
      case "accent":
        return { bg: colors.accentSoft, fg: colors.accentSoftForeground };
      case "success":
        return { bg: colors.successSoft, fg: colors.successSoftForeground };
      case "warning":
        return { bg: colors.warningSoft, fg: colors.warningSoftForeground };
      case "danger":
        return { bg: colors.dangerSoft, fg: colors.dangerSoftForeground };
      default:
        return { bg: colors.surfaceSecondary, fg: colors.foreground };
    }
  }
  switch (tone) {
    case "accent":
      return { bg: colors.accent, fg: colors.accentForeground };
    case "success":
      return { bg: colors.success, fg: colors.successForeground };
    case "warning":
      return { bg: colors.warning, fg: colors.warningForeground };
    case "danger":
      return { bg: colors.danger, fg: colors.dangerForeground };
    default:
      return { bg: colors.default, fg: colors.defaultForeground };
  }
}

function toNativeActions(
  actions: readonly SwipeAction[] | undefined,
  tokens: ResolvedThemeTokens,
  variant: SwipeActionsVariant,
): NativeSwipeAction[] {
  if (!actions?.length) return [];
  return actions.map((item) => {
    const { bg, fg } = resolveToneColors(tokens, variant, resolveSwipeActionTone(item));
    return {
      id: item.id,
      label: item.label,
      icon: item.icon,
      backgroundColor: processColor(bg),
      foregroundColor: processColor(fg),
      destructive: Boolean(item.destructive),
      collapseOnTrigger: shouldCollapseAction(item),
      closeOnTrigger: shouldCloseAction(item),
    };
  });
}

function Group({ groupId, api, children }: SwipeActionsGroupProps) {
  const generatedId = useId();
  const resolvedId = groupId ?? `swipe-group-${generatedId}`;
  const coordinator = useMemo(() => createSwipeGroupCoordinator(), []);
  const actions = useMemo<SwipeActionsGroupActions>(
    () => ({
      closeAll: (source?: ActionSource) => coordinator.closeAll(source ?? "api"),
    }),
    [coordinator],
  );
  useLayoutEffect(() => api?.attach(actions), [api, actions]);
  const value = useMemo<GroupContextValue>(
    () => ({ groupId: resolvedId, coordinator }),
    [resolvedId, coordinator],
  );
  return <GroupContext.Provider value={value}>{children}</GroupContext.Provider>;
}

function Root(props: SwipeActionsProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const group = useContext(GroupContext);
  const rowId = useId();
  const native = useRef<NativeSwipeActions | null>(null);
  const [androidLayoutCollapsed, setAndroidLayoutCollapsed] = useState(false);
  const reduced = reducedMotionFor(theme, props.reducedMotion);
  const groupId = props.groupId ?? group?.groupId ?? "default";
  const variant = props.variant ?? "filled";
  const size = props.size ?? "md";

  const writeNativeEdge = useCallback(
    (edge: SwipeEdge) => {
      native.current?.setOpenEdge(edge, !reduced);
    },
    [reduced],
  );

  const { model, localValue } = useNativeValue(props, createSwipeActionsModel, writeNativeEdge);

  const bind = useCallback(
    (view: NativeSwipeActions | null) => {
      native.current = view;
      view?.setOpenEdge(model.get(), false);
    },
    [model],
  );

  // Register row in JS group coordinator for `closeAll()` and deterministic tests.
  useLayoutEffect(() => {
    if (!group) return;
    return group.coordinator.register(rowId, (source) => {
      if (model.get() !== "none") {
        model.setOpenEdge("none", source);
        native.current?.setOpenEdge("none", !reduced);
      }
    });
  }, [group, rowId, model, reduced]);

  const wrappedActions = useMemo<SwipeActionsActions>(
    () => ({
      open(edge, source = "api") {
        const { status } = model.setOpenEdge(edge, source);
        if (status === "accepted") {
          group?.coordinator.notifyOpened(rowId, source);
          native.current?.setOpenEdge(edge, !reduced);
        }
        return status;
      },
      close(source = "api") {
        const { status } = model.setOpenEdge("none", source);
        if (status === "accepted") {
          group?.coordinator.notifyClosed(rowId);
          native.current?.setOpenEdge("none", !reduced);
        }
        return status;
      },
      trigger(actionId, source = "api") {
        const outcome = model.trigger(actionId, source);
        if (outcome.status === "accepted") {
          if (outcome.collapse) {
            group?.coordinator.notifyClosed(rowId);
            native.current?.collapse(actionId);
          } else if (outcome.close) {
            group?.coordinator.notifyClosed(rowId);
            native.current?.setOpenEdge("none", !reduced);
          } else if (outcome.edge) {
            group?.coordinator.notifyOpened(rowId, source);
            native.current?.setOpenEdge(outcome.edge, !reduced);
          }
        }
        return outcome.status;
      },
      collapse(actionId, source = "api") {
        const status = model.collapse(actionId, source);
        if (status === "accepted") {
          group?.coordinator.notifyClosed(rowId);
          native.current?.collapse(actionId ?? "");
        }
        return status;
      },
      reset() {
        const status = model.reset();
        if (status === "accepted") {
          native.current?.resetCollapse();
          setAndroidLayoutCollapsed(false);
        }
        return status;
      },
    }),
    [model, group, rowId, reduced],
  );

  useLayoutEffect(() => props.api?.attach(wrappedActions), [props.api, wrappedActions]);

  const handleNativeOpenChange = useStableCallback((edge: SwipeEdge, fromUser: boolean) => {
    const source: ActionSource = fromUser ? "user" : "api";
    const { status } = model.setOpenEdge(edge, source);
    if (status === "accepted" || status === "requested") {
      if (edge !== "none") group?.coordinator.notifyOpened(rowId, source);
      else group?.coordinator.notifyClosed(rowId);
    } else if (status === "refused" || status === "disabled") {
      native.current?.setOpenEdge(model.get(), !reduced);
    }
  });

  const handleNativeAction = useStableCallback(
    (actionId: string, triggerRaw: string, _edge: SwipeEdge) => {
      const triggerKind: SwipeActionTrigger =
        triggerRaw === "full-swipe" || triggerRaw === "accessibility" ? triggerRaw : "tap";
      const outcome = model.trigger(actionId, "user", triggerKind);
      if (outcome.status === "accepted") {
        if (outcome.collapse) {
          group?.coordinator.notifyClosed(rowId);
          native.current?.collapse(actionId);
        } else if (outcome.close) {
          group?.coordinator.notifyClosed(rowId);
          native.current?.setOpenEdge("none", !reduced);
        } else if (outcome.edge) {
          group?.coordinator.notifyOpened(rowId, "user");
          native.current?.setOpenEdge(outcome.edge, !reduced);
        }
      } else {
        // Owner prevented default or control is disabled: snap cleanly back to committed edge.
        native.current?.setOpenEdge(model.get(), !reduced);
      }
    },
  );

  const handleCollapseComplete = useStableCallback((actionId: string) => {
    if (!model.isCollapsed()) return;
    if (Platform.OS === "android") setAndroidLayoutCollapsed(true);
    props.onCollapseComplete?.(actionId);
  });

  const openEdge = props.openEdge ?? localValue;
  const hasLeading = (props.leading?.length ?? 0) > 0;
  const hasTrailing = (props.trailing?.length ?? 0) > 0;
  const disabled = props.disabled ?? false;
  const state: SwipeActionsState = {
    openEdge,
    collapsed: model.isCollapsed(),
    disabled,
    hasLeading,
    hasTrailing,
  };

  const allActions = useMemo(
    () => [...(props.leading ?? []), ...(props.trailing ?? [])],
    [props.leading, props.trailing],
  );

  const findAction = useStableCallback((actionId: string) =>
    resolveSwipeAction({ leading: props.leading, trailing: props.trailing }, actionId)?.action,
  );

  const agentActions = useMemo(() => {
    const map: Record<string, AgentAction> = {
      close: action(noArgs, (_, source) => {
        const res = model.setOpenEdge("none", source);
        if (res.status === "accepted") {
          group?.coordinator.notifyClosed(rowId);
          native.current?.setOpenEdge("none", !reduced);
        }
        return res.settled;
      }),
      trigger: action(
        (input): input is string => typeof input === "string" && input.length > 0,
        (actionId, source) => wrappedActions.trigger(actionId, source),
        (actionId) => findAction(actionId)?.confirm,
      ),
    };
    if (hasLeading) {
      map.openLeading = action(noArgs, (_, source) => {
        const res = model.setOpenEdge("leading", source);
        if (res.status === "accepted") {
          group?.coordinator.notifyOpened(rowId, source);
          native.current?.setOpenEdge("leading", !reduced);
        }
        return res.settled;
      });
    }
    if (hasTrailing) {
      map.openTrailing = action(noArgs, (_, source) => {
        const res = model.setOpenEdge("trailing", source);
        if (res.status === "accepted") {
          group?.coordinator.notifyOpened(rowId, source);
          native.current?.setOpenEdge("trailing", !reduced);
        }
        return res.settled;
      });
    }
    return map;
  }, [model, group, rowId, reduced, wrappedActions, findAction, hasLeading, hasTrailing]);

  useAgentControl(props.agentId, {
    component: "SwipeActions",
    role: "group",
    name: props.label,
    value: openEdge,
    state: { disabled },
    options: allActions.map(({ id, label }) => ({ key: id, name: label })),
    actions: agentActions,
  });

  const { context, style } = usePartStyles<
    SwipeActionsPart,
    SwipeActionsVariant,
    SwipeActionsSize,
    SwipeActionsState
  >(tokens, variant, size, state, defaults, props.styles, "swipeActions");

  const instance = useMemo<Instance>(() => ({ context, style }), [context, style]);

  const leadingNative = useMemo(
    () => toNativeActions(props.leading, tokens, variant),
    [props.leading, tokens, variant],
  );
  const trailingNative = useMemo(
    () => toNativeActions(props.trailing, tokens, variant),
    [props.trailing, tokens, variant],
  );

  const rootStyle = style("root");
  const actionStyle = style("action");
  const labelStyle = style("actionLabel");

  const resolvedActionWidth =
    props.actionWidth ??
    (typeof actionStyle.layout?.width === "number" ? actionStyle.layout.width : actionWidths[size]);
  const labelFontSize = labelStyle.text?.fontSize ?? tokens.text.footnote.fontSize;
  const spring = tokens.motion.spring.snappy;
  const collapseDuration = motionDuration(theme, "disclosure");
  const rootLayout = useMemo(
    () => ({
      ...rootStyle.layout,
      ...props.layout,
      ...(androidLayoutCollapsed ? { height: 0, minHeight: 0, maxHeight: 0 } : {}),
    }),
    [rootStyle.layout, props.layout, androidLayoutCollapsed],
  );

  return (
    <parts.Provider instance={instance}>
      <SwipeActionsHost
        ref={bind}
        label={props.label}
        overflowLabel={props.overflowLabel ?? "More actions"}
        groupId={groupId}
        leadingActions={leadingNative}
        trailingActions={trailingNative}
        actionWidth={resolvedActionWidth}
        labelFontSize={labelFontSize}
        fullSwipeLeading={props.fullSwipeLeading ?? true}
        fullSwipeTrailing={props.fullSwipeTrailing ?? true}
        fullSwipeThreshold={props.fullSwipeThreshold ?? 0.55}
        closeOnScroll={props.closeOnScroll ?? true}
        disabled={disabled}
        reducedMotion={reduced}
        springDuration={reduced ? 0 : spring.duration}
        springDampingRatio={spring.dampingRatio}
        collapseDuration={collapseDuration}
        onOpenChange={handleNativeOpenChange}
        onAction={handleNativeAction}
        onCollapseComplete={handleCollapseComplete}
        layout={rootLayout}
        style={rootStyle.style}
      >
        {props.children}
      </SwipeActionsHost>
    </parts.Provider>
  );
}

const Content = memo(function Content({
  children,
  layout,
  ...props
}: PartProps<SwipeActionsPart> & Pick<SharedViewProps, "layout"> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "content");
  const resolved = instance.style(part);
  const mergedLayout = useMemo(
    () => ({ ...resolved.layout, ...layout }),
    [resolved.layout, layout],
  );
  return (
    <View layout={mergedLayout} style={resolved.style}>
      {children}
    </View>
  );
});

export const SwipeActions = { Group, Root, Content };
