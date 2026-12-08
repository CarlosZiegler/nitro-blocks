import {
  memo,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  processColor,
  ScrollView,
  ScrollViewContent,
  Text,
  useRootContext,
  useSafeAreaInsets,
} from "nitro-ui-renderer";
import { AgentPresentation } from "../../agent";
import { useStableCallback } from "../../core";
import { Semantics } from "../../native/semantics";
import {
  usePartStyles,
  useShallowStable,
  type PartProps,
} from "../../parts";
import { useTheme } from "../../theme";
import { useOverlay } from "../../native/presentation/use-overlay";
import { useOverlayInsets } from "../../native/presentation/overlay-region";
import { useOverlayChoice } from "../../native/presentation/use-overlay-choice";
import { OverlayTrigger } from "../../native/presentation/overlay-trigger";
import {
  presentationMotion,
  resolveOverlayBackdrop,
  type OverlayChangeReason,
} from "../../native/presentation/overlay-backdrop";
import { DialogHost } from "./native-dialog";
import {
  pressDialogAction,
  resolveDialogActionStyle,
  type DialogActions,
  type DialogState,
} from "./primitive";

import { DialogAgent, TriggerAgent } from "./dialog-agent";
import { defaults, parts, useDialogPart, type DialogInstance, type DialogPart, type DialogProps, type DialogSize, type DialogVariant } from "./dialog-context";

function Root(props: DialogProps) {
  const { tokens } = useTheme();
  const overlay = useOverlay({
    open: props.value,
    defaultOpen: props.defaultValue,
    disabled: props.disabled,
    onOpenChange: props.onValueChange,
  });
  const press = useOverlayChoice(
    (id, source) => overlay.isMounted()
      ? pressDialogAction(
          { open: overlay.read(), disabled: !!props.disabled },
          props.actions?.find((choice) => choice.id === id),
          source,
        )
      : "unavailable",
    overlay,
  );
  const { open: show, close: cancel } = overlay;
  const api = useMemo<DialogActions>(() => ({ open: show, cancel, press }), [show, cancel, press]);
  useLayoutEffect(() => props.api?.attach(api), [props.api, api]);

  const open = overlay.visible;
  const variant = props.variant ?? "alert";
  const state = { open, disabled: !!props.disabled };
  const appearance = usePartStyles<DialogPart, DialogVariant, DialogSize, DialogState>(
    tokens, variant, props.size ?? (variant === "custom" ? "bounded" : "system"),
    state, defaults, props.styles, "dialog",
  );
  const instance = useShallowStable({
    props: useShallowStable(props),
    api,
    read: overlay.read,
    settleChange: overlay.settle,
    trigger: overlay.bindAnchor,
    returnFocus: overlay.anchor,
    ...appearance,
  } satisfies DialogInstance);
  return (
    <parts.Provider instance={instance}>
      {props.children ?? (
        <>
          <Trigger />
          <Content />
        </>
      )}
      <TriggerAgent instance={instance} read={overlay.read} />
    </parts.Provider>
  );
}

type TextPartProps = PartProps<DialogPart> & { children?: string };

const DialogButton = memo(OverlayTrigger);

const Trigger = memo(function Trigger({ children, ...props }: TextPartProps) {
  const { instance, part } = parts.usePart(props, "trigger");
  const activate = useStableCallback(() => instance.api.open("user", "trigger"));
  return (
    <DialogButton
      buttonRef={instance.trigger}
      label={children ?? instance.props.label}
      disabled={instance.context.state.disabled}
      activate={activate}
      resolved={instance.style(part)}
      material
    />
  );
});

function Content({ children, ...partProps }: PartProps<DialogPart> & { children?: ReactNode }) {
  const { instance } = parts.usePart(partProps, "content");
  const {
    props,
    api,
    read,
    context: { state, variant },
  } = instance;
  const { scheme, tokens, reducedMotion } = useTheme();
  const { layout, style } = useDialogPart(partProps, "content");
  const { height, maxWidth, ...contentLayout } = layout ?? {};
  const custom = variant === "custom";
  const viewport = useRootContext();
  const insets = useSafeAreaInsets();
  const { getWidth, subscribe } = useMemo(
    () => ({
      getWidth: () => viewport.view.getFrame().width,
      subscribe: (update: () => void) => viewport.addOnSizeChangedListener(update).remove,
    }),
    [viewport],
  );
  const viewportWidth = useSyncExternalStore(subscribe, getWidth);
  // Inside FoldSafeOverlays the card fits one side of a separating fold.
  const placement = useOverlayInsets();
  const cardWidth = Math.max(
    0,
    viewportWidth - Math.max(insets.left, placement.left) - Math.max(insets.right, placement.right) - 32,
  );
  const choices = props.actions;
  const nativeChoices = useMemo(() => (choices ?? []).map(({ id, label, disabled, destructive }) => ({
    id, label, disabled: !!disabled || state.disabled, destructive: !!destructive,
  })), [choices, state.disabled]);
  const onChoice = useStableCallback((id: string) => api.press(id, "user"));
  const onCancel = useStableCallback((reason: OverlayChangeReason) => api.cancel("user", reason));
  const { overlay, overlayOpacity, dismissOnOverlayPress } = props;
  const blurMaterial = props.overlayBlur?.material;
  const blurIntensity = props.overlayBlur?.intensity;
  // Inline `overlayBlur` objects are compared by field, so a parent render does not re-send them.
  const backdrop = useMemo(
    () => resolveOverlayBackdrop(
      {
        overlay,
        overlayOpacity,
        overlayBlur: { material: blurMaterial, intensity: blurIntensity },
        dismissOnOverlayPress,
      },
      tokens,
    ),
    [overlay, overlayOpacity, blurMaterial, blurIntensity, dismissOnOverlayPress, tokens],
  );
  const motion = useMemo(() => presentationMotion(tokens, reducedMotion), [tokens, reducedMotion]);
  return (
    <AgentPresentation active={state.open}>
      <DialogHost
        open={state.open}
        custom={custom}
        dark={scheme === "dark"}
        // The custom panel crossfades under reduced motion; system alerts follow UIKit and Android.
        animatePresentation={custom || !reducedMotion}
        motion={motion}
        title={props.title}
        message={props.description}
        cancelLabel={props.cancelLabel}
        returnFocus={instance.returnFocus}
        backdropColor={processColor(backdrop.fallbackColor)}
        scrim={backdrop.overlay}
        scrimColor={processColor(backdrop.color)}
        scrimMaterial={backdrop.material}
        scrimIntensity={backdrop.intensity}
        dismissOnScrimPress={backdrop.dismissOnPress}
        choices={nativeChoices}
        onChoice={onChoice}
        onCancel={onCancel}
        layout={{
          position: "absolute",
          width: custom ? cardWidth : 0,
          height: custom ? height : 0,
          maxWidth,
        }}
      >
        {custom && (
          <ScrollView layout={{ flex: 1 }} style={style} contentInsetAdjustmentBehavior="never">
            <ScrollViewContent layout={contentLayout}>
              {children ?? (
                <>
                  <Title />
                  <Description />
                  {choices?.map(({ id }) => (
                    <Action key={id} id={id} />
                  ))}
                  <Cancel />
                </>
              )}
            </ScrollViewContent>
          </ScrollView>
        )}
      </DialogHost>
      {state.open && <DialogAgent instance={instance} read={read} />}
    </AgentPresentation>
  );
}

function Title({ children, ...props }: TextPartProps) {
  const { instance } = parts.usePart(props, "title");
  const { text, ...view } = useDialogPart(props, "title");
  const label = children ?? instance.props.title;
  return (
    <Semantics label={label} role="text" heading {...view}>
      <Text {...text}>{label}</Text>
    </Semantics>
  );
}

function Description({ children, ...props }: TextPartProps) {
  const { instance } = parts.usePart(props, "description");
  const { text, ...view } = useDialogPart(props, "description");
  const label = children ?? instance.props.description;
  return label ? (
    <Text {...view} {...text}>
      {label}
    </Text>
  ) : null;
}

const Action = memo(function Action({ id, children, ...props }: TextPartProps & { id: string }) {
  const { instance, part } = parts.usePart(props, "action");
  const choice = instance.props.actions?.find((item) => item.id === id);
  const { context: { tokens } } = instance;
  const resolved = instance.style(part);
  const destructive = choice?.destructive;
  const appearance = useMemo(
    () => resolveDialogActionStyle(resolved, destructive, tokens),
    [resolved, destructive, tokens],
  );
  const activate = useStableCallback(() => instance.api.press(id, "user"));
  return choice ? (
    <DialogButton
      label={children ?? choice.label}
      disabled={instance.context.state.disabled || !!choice.disabled}
      activate={activate}
      resolved={appearance}
    />
  ) : null;
});

const Cancel = memo(function Cancel({ children, ...props }: TextPartProps) {
  const { instance, part } = parts.usePart(props, "cancel");
  const activate = useStableCallback(() => instance.api.cancel("user", "cancel"));
  return (
    <DialogButton
      label={children ?? instance.props.cancelLabel}
      disabled={false}
      activate={activate}
      resolved={instance.style(part)}
      material
    />
  );
});

export const Dialog = { Root, Trigger, Content, Title, Description, Action, Cancel };
