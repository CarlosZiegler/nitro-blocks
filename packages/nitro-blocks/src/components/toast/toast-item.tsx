import { memo, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { Text, type Animator, type SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl, useAgentSecret } from "../../agent";
import { useStableCallback } from "../../core";
import { Icon } from "../../native/icon";
import { MaterialView } from "../../native/material";
import { Semantics } from "../../native/semantics";
import { usePartStyles, useShallowStable, type PartProps } from "../../parts";
import { motionCurve, motionDuration, useTheme } from "../../theme";
import { toastIdentity, type ToastRecord, type ToastSize, type ToastState, type ToastVariant } from "./primitive";
import { buildToastAgentControl, createToastAgentActions } from "./toast-agent";
import type { NativeSemanticsView } from "../../native/semantics/NativeSemanticsView.nitro";
import { LeavingContext, RegionContext, defaults, parts, symbols, useToastPart, type ToastPart, type ToastStyles } from "./toast-context";

export type ToastItemProps = PartProps<ToastPart> &
  Pick<SharedViewProps, "layout"> & {
    toast: ToastRecord;
    dismissLabel?: string;
    agentId?: string;
    styles?: ToastStyles;
    children?: ReactNode;
  };

export const ToastItem = memo(function Item({
  toast,
  dismissLabel,
  agentId,
  styles: itemStyles,
  layout,
  part = "item",
  children,
}: ToastItemProps) {
  const region = useContext(RegionContext);
  if (!region) throw new Error("Toast.Item must be rendered inside Toast.Region.");

  const theme = useTheme();
  const { tokens } = theme;
  const resolvedDismissLabel = toast.dismissLabel ?? dismissLabel ?? region.dismissLabel;
  const { style } = usePartStyles<ToastPart, ToastVariant, ToastSize, ToastState>(
    tokens, toast.variant, "content",
    { count: region.count, hasError: region.hasError, glass: theme.material === "glass", hasAction: !!toast.action },
    defaults, itemStyles ?? region.styles, "toast",
  );
  const leaving = useContext(LeavingContext);
  const entry = useRef<NativeSemanticsView | null>(null);
  useToastMotion(entry, toast.id, leaving);

  const secretScope = useAgentSecret();
  const toastAction = toast.action;
  const actionDisabled = Boolean(toastAction?.disabled);
  const confirmMessage = toastAction?.confirm?.message;
  const confirmApprove = toastAction?.confirm?.approveLabel;
  const confirmCancel = toastAction?.confirm?.cancelLabel;
  const agentActions = useMemo(
    () => createToastAgentActions(region.toaster, toast),
    [
      region.toaster,
      toast.id,
      toast.revision,
      toastAction,
      actionDisabled,
      confirmMessage,
      confirmApprove,
      confirmCancel,
    ],
  );

  useAgentControl(
    toastIdentity(toast, agentId),
    buildToastAgentControl({
      toaster: region.toaster,
      toast,
      secretScope,
      actions: agentActions,
    }),
    { discoverable: !leaving },
  );

  const instance = useShallowStable({
    style,
    toaster: region.toaster,
    toast,
    dismissLabel: resolvedDismissLabel,
    leaving,
  });
  const resolved = style(part);
  return (
    <parts.Provider instance={instance}>
      <Semantics
        ref={entry}
        accessibilityHidden={leaving}
        isUserInteractionEnabled={!leaving}
        layout={{ ...resolved.layout, ...layout }}
      >
        <MaterialView
          isUserInteractionEnabled={false}
          layout={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
          style={resolved.style}
          fallback={{ background: tokens.colors.overlay }}
        />
        {children ?? (
          <>
            <ToastIcon />
            <Message />
            {toast.action && <Action />}
            <Dismiss />
          </>
        )}
      </Semantics>
    </parts.Provider>
  );
});

/**
 * A new toast fades in and rises `enterOffset` from the placement edge. A removed one fades out
 * in its slot, and a neighbour coming or going slides it with the `snappy` spring from where it is.
 * An update in place does not enter again. Reduced motion, even mid-animation, shows the end state.
 */
function useToastMotion(
  entry: { current: NativeSemanticsView | null },
  id: string,
  leaving: boolean,
) {
  const region = useContext(RegionContext);
  const theme = useTheme();
  const { motion } = theme.tokens;
  const reduced = theme.reducedMotion;
  const fade = useRef<Animator | undefined>(undefined);
  const slide = useRef<Animator | undefined>(undefined);
  const stop = (animator: { current: Animator | undefined }) => {
    animator.current?.stopAnimation(true);
    animator.current = undefined;
  };
  const latest = useRef({ reduced, spring: motion.spring.snappy });
  latest.current = { reduced, spring: motion.spring.snappy };

  // Entrance, once per mounted toast.
  const enter = motionDuration(theme, "enter");
  const enterOffset = region?.placement === "top" ? -motion.enterOffset : motion.enterOffset;
  const enterCurve = motionCurve(motion.easing.enter);
  useLayoutEffect(() => {
    const view = entry.current;
    if (!view || enter === 0 || leaving) return;
    view.opacity = 0;
    view.setTranslation(0, enterOffset, 0);
    fade.current = view.animate(enter, enterCurve, () => {
      view.opacity = 1;
    });
    slide.current = view.animate(enter, enterCurve, () => view.setTranslation(0, 0, 0));
    fade.current.startAnimation();
    slide.current.startAnimation();
    // Mount only: a later update keeps the toast where it is.
  }, []);

  // Exit, or a toast shown again with its id while it was leaving.
  const exit = motionDuration(theme, "exit");
  const exitCurve = motionCurve(motion.easing.exit);
  const wasLeaving = useRef(false);
  useLayoutEffect(() => {
    const view = entry.current;
    if (!view || leaving === wasLeaving.current) return;
    wasLeaving.current = leaving;
    stop(fade);
    if (!leaving) {
      view.opacity = 1;
      return;
    }
    if (exit === 0) {
      view.opacity = 0;
      return;
    }
    fade.current = view.animate(exit, exitCurve, () => {
      view.opacity = 0;
    });
    fade.current.startAnimation();
  }, [leaving, exit, exitCurve]);

  // Reduced motion turning on mid-animation shows the end state.
  useLayoutEffect(() => {
    const view = entry.current;
    if (!reduced || !view) return;
    stop(fade);
    stop(slide);
    view.opacity = wasLeaving.current ? 0 : 1;
    view.setTranslation(0, 0, 0);
  }, [reduced]);

  const track = region?.track;
  useLayoutEffect(() => {
    const view = entry.current;
    if (!view || !track) return;
    return track(id, {
      top: () => view.getFrame().y,
      shift(offset) {
        if (latest.current.reduced) return;
        stop(slide);
        view.setTranslation(0, view.translation.y + offset, 0);
        const { duration, dampingRatio } = latest.current.spring;
        const animator = view.animateSpring(duration, dampingRatio, () => view.setTranslation(0, 0, 0));
        slide.current = animator;
        animator.startAnimation();
      },
    });
  }, [track, id]);

  useLayoutEffect(
    () => () => {
      stop(fade);
      stop(slide);
    },
    [],
  );
}

const fallbackGlyphs = { default: "ℹ", accent: "✦", success: "✓", warning: "!", danger: "×" };

export function ToastIcon(props: PartProps<ToastPart>) {
  const { instance } = parts.usePart(props, "icon");
  const { layout, style, text } = useToastPart(props, "icon");
  return (
    <Semantics accessibilityHidden layout={layout} style={style}>
      {Platform.OS === "android"
        ? <Text color={text?.color} fontSize={20} fontWeight="bold">{fallbackGlyphs[instance.toast.intent]}</Text>
        : <Icon symbol={instance.toast.icon ?? symbols[instance.toast.intent]} color={text?.color} />}
    </Semantics>
  );
}

export function Message({ children, ...props }: PartProps<ToastPart> & { children?: string }) {
  const { instance } = parts.usePart(props, "message");
  const { text, ...view } = useToastPart(props, "message");
  const content = children ?? instance.toast.message;
  return (
    <Text {...view} {...text}>
      {content}
    </Text>
  );
}

export function Action({ children, ...props }: PartProps<ToastPart> & { children?: ReactNode }) {
  const { instance } = parts.usePart(props, "action");
  const toastAction = instance.toast.action;
  const { text, layout, style } = useToastPart(props, "action");
  const activate = useStableCallback(() => {
    if (toastAction && !instance.leaving) {
      instance.toaster.pressAction(instance.toast.id, toastAction.id, "user");
    }
  });
  if (!toastAction) return null;
  return (
    <Semantics
      role="button"
      label={toastAction.label}
      disabled={(toastAction.disabled ?? false) || instance.leaving}
      onActivate={activate}
      layout={layout}
      style={style}
    >
      {children ?? <Text {...text}>{toastAction.label}</Text>}
    </Semantics>
  );
}

export function Dismiss({
  label,
  children,
  ...props
}: PartProps<ToastPart> & { label?: string; children?: ReactNode }) {
  const { instance } = parts.usePart(props, "dismiss");
  const { text, layout, style } = useToastPart(props, "dismiss");
  const accessibleLabel = label ?? instance.dismissLabel;
  const activate = useStableCallback(() => {
    if (!instance.leaving) instance.toaster.dismiss(instance.toast.id, "user");
  });
  return (
    <Semantics
      role="button"
      label={accessibleLabel}
      disabled={instance.leaving}
      onActivate={activate}
      layout={layout}
      style={style}
    >
      {children ?? <Text {...text}>{"×"}</Text>}
    </Semantics>
  );
}
