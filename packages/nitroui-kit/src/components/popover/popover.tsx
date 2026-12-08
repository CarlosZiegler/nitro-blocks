import { memo, useLayoutEffect, useMemo, type ReactNode } from "react";
import { processColor, ScrollView, ScrollViewContent, Text } from "nitro-ui-renderer";
import { action, AgentPresentation, noArgs, useAgentControl } from "../../agent";
import { useChoiceAction } from "../../agent/choice-action";
import { useStableCallback, type Controller } from "../../core";
import { OverlayTrigger, overlayButtonStyle } from "../../native/presentation/overlay-trigger";
import { useOverlayRegion } from "../../native/presentation/overlay-region";
import { useOverlay, type OverlayOptions } from "../../native/presentation/use-overlay";
import type { OverlayChangeReason } from "../../native/presentation/overlay-backdrop";
import { useOverlayChoice } from "../../native/presentation/use-overlay-choice";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, useShallowStable, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { textStyle, useTheme } from "../../theme";
import type { DialogChoice, PopoverArrow } from "../dialog/NativeDialog.nitro";
import { DialogHost } from "../dialog/native-dialog";
import { pressDialogAction } from "../dialog/primitive";
import { popoverPrimitive, type PopoverAction, type PopoverActions, type PopoverState } from "./primitive";

export type PopoverPart = (typeof popoverPrimitive.parts)[number];
export type PopoverVariant = "anchored";
export type PopoverSize = "sm" | "md" | "lg";
export type PopoverStyles = PartStyles<PopoverPart, PopoverVariant, PopoverSize, PopoverState>;

export type PopoverProps = OverlayOptions & {
  label: string;
  title: string;
  message?: string;
  closeLabel?: string;
  actions?: readonly PopoverAction[];
  arrow?: PopoverArrow;
  size?: PopoverSize;
  styles?: PopoverStyles;
  api?: Controller<PopoverActions>;
  agentId?: string;
  children?: ReactNode;
};

type Instance = {
  props: PopoverProps;
  overlay: ReturnType<typeof useOverlay>;
  api: PopoverActions;
  style: PartStyleResolver<PopoverPart>;
};

const parts = createParts<PopoverPart, Instance>("Popover");
const dimensions = { sm: 224, md: 268, lg: 304 };
const defaults: PopoverStyles = {
  trigger: overlayButtonStyle,
  content: ({ tokens, size }) => ({
    layout: { width: dimensions[size], padding: tokens.spacing.lg, gap: tokens.spacing.sm },
  }),
  title: ({ tokens }) => ({ text: textStyle(tokens, "headline", tokens.colors.overlayForeground) }),
  description: ({ tokens }) => ({ text: textStyle(tokens, "subheadline", tokens.colors.muted) }),
  action: ({ tokens, state }) => ({
    ...overlayButtonStyle({ tokens, state }),
    text: textStyle(tokens, "callout", tokens.colors.defaultForeground),
  }),
  close: ({ tokens }) => ({
    layout: { minHeight: 44, justifyContent: "center", alignItems: "center" },
    text: textStyle(tokens, "callout", tokens.colors.link),
  }),
};

export function usePopoverPart(props: PartProps<PopoverPart>, defaultPart: PopoverPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: PopoverProps) {
  const { tokens } = useTheme();
  const overlay = useShallowStable(useOverlay(props));
  const { open, close } = overlay;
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
  const api = useMemo(() => ({ open, close, press }), [open, close, press]);
  useLayoutEffect(() => props.api?.attach(api), [props.api, api]);
  const state = { open: overlay.visible, disabled: !!props.disabled };
  const { style } = usePartStyles<PopoverPart, PopoverVariant, PopoverSize, PopoverState>(
    tokens, "anchored", props.size ?? "md", state, defaults, props.styles, "popover",
  );
  const instance = useShallowStable({ props: useShallowStable(props), overlay, api, style });
  return (
    <parts.Provider instance={instance}>
      {props.children ?? <><Trigger /><Content /></>}
      <PopoverAgent instance={instance} />
    </parts.Provider>
  );
}

function PopoverAgent({ instance, popup = false }: { instance: Instance; popup?: boolean }) {
  const { props, api, overlay } = instance;
  const press = useChoiceAction(popup ? props.actions : undefined, api.press);
  useAgentControl(props.agentId, {
    component: "Popover",
    role: popup ? "dialog" : "button",
    name: popup ? props.title : props.label,
    text: popup ? props.message : undefined,
    state: { disabled: !!props.disabled },
    options: popup ? props.actions?.map(({ id, label }) => ({ key: id, name: label })) : undefined,
    actions: popup
      ? { close: action(noArgs, (_, source) => overlay.settle(api.close(source), false, overlay.read)), press }
      : { open: action(noArgs, (_, source) => overlay.settle(api.open(source), true, overlay.read)) },
  });
  return null;
}

type TextPartProps = PartProps<PopoverPart> & { children?: string };

const Trigger = memo(function Trigger({ children, ...props }: TextPartProps) {
  const { instance } = parts.usePart(props, "trigger");
  const activate = useStableCallback(() => instance.api.open("user", "trigger"));
  return (
    <OverlayTrigger
      label={children ?? instance.props.label}
      disabled={!!instance.props.disabled}
      activate={activate}
      buttonRef={instance.overlay.bindAnchor}
      material
      resolved={usePopoverPart(props, "trigger")}
    />
  );
});

const noChoices: DialogChoice[] = [];
const ignoreChoice = () => {};

const Content = memo(function Content({ children, ...partProps }: PartProps<PopoverPart> & { children?: ReactNode }) {
  const { instance } = parts.usePart(partProps, "content");
  const { props, overlay } = instance;
  const theme = useTheme();
  const close = useStableCallback((reason: OverlayChangeReason) => instance.api.close("user", reason));
  const { layout, style } = usePopoverPart(partProps, "content");
  const { width: preferredWidth, height, ...insets } = layout ?? {};
  // Inside FoldSafeOverlays a popover stays narrower than one side of a separating fold.
  const region = useOverlayRegion();
  const width =
    region && typeof preferredWidth === "number"
      ? Math.min(preferredWidth, Math.max(0, region.width - 2 * theme.tokens.spacing.md))
      : preferredWidth;
  const actions = props.actions ?? [];
  const contentHeight = (props.message ? 148 : 94) + (actions.length + Number(!!props.closeLabel)) * 52;
  return (
    <AgentPresentation active={overlay.visible}>
      <DialogHost
        presentationMode="popover"
        open={overlay.visible}
        custom
        arrow={props.arrow}
        returnFocus={overlay.anchor}
        glass={theme.material === "glass"}
        overlayColor={processColor(theme.tokens.colors.overlay)}
        dark={theme.scheme === "dark"}
        animatePresentation={!theme.reducedMotion}
        title={props.title}
        message={props.message}
        cancelLabel={props.closeLabel ?? ""}
        choices={noChoices}
        onChoice={ignoreChoice}
        onCancel={close}
        layout={{ position: "absolute", width, height: height ?? Math.min(328, contentHeight) }}
      >
        <ScrollView layout={{ flex: 1 }} style={style} contentInsetAdjustmentBehavior="never">
          <ScrollViewContent layout={insets}>
            {children ?? (
              <>
                <Title />
                <Description />
                {actions.map(({ id }) => <Action key={id} id={id} />)}
                {props.closeLabel && <Close />}
              </>
            )}
          </ScrollViewContent>
        </ScrollView>
      </DialogHost>
      {overlay.visible && <PopoverAgent instance={instance} popup />}
    </AgentPresentation>
  );
});

function Title({ children, ...props }: TextPartProps) {
  const { instance } = parts.usePart(props, "title");
  const { text, ...view } = usePopoverPart(props, "title");
  const label = children ?? instance.props.title;
  return <Semantics role="text" heading label={label} {...view}><Text {...text}>{label}</Text></Semantics>;
}

function Description({ children, ...props }: TextPartProps) {
  const { instance } = parts.usePart(props, "description");
  const { text, ...view } = usePopoverPart(props, "description");
  const label = children ?? instance.props.message;
  return label ? <Text {...view} {...text}>{label}</Text> : null;
}

function Action({ id, children, ...props }: TextPartProps & { id: string }) {
  const { instance } = parts.usePart(props, "action");
  const activate = useStableCallback(() => instance.api.press(id, "user"));
  const choice = instance.props.actions?.find((item) => item.id === id);
  const resolved = usePopoverPart(props, "action");
  const { tokens } = useTheme();
  if (!choice) return null;
  return (
    <OverlayTrigger
      label={children ?? choice.label}
      disabled={!!(instance.props.disabled || choice.disabled)}
      activate={activate}
      resolved={choice.destructive
        ? { ...resolved, text: { ...resolved.text, color: tokens.colors.danger } }
        : resolved}
    />
  );
}

function Close({ children, ...props }: TextPartProps) {
  const { instance } = parts.usePart(props, "close");
  const activate = useStableCallback(() => instance.api.close("user", "cancel"));
  const resolved = usePopoverPart(props, "close");
  const label = children ?? instance.props.closeLabel;
  return label ? <OverlayTrigger label={label} disabled={false} activate={activate} resolved={resolved} /> : null;
}

export const Popover = { Root, Trigger, Content, Title, Description, Action, Close };
