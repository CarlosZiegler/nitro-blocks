import { memo, useLayoutEffect, useMemo, type ReactNode } from "react";
import { action, AgentPresentation, noArgs, useAgentControl } from "../../agent";
import { useChoiceAction } from "../../agent/choice-action";
import { useStableCallback, type ActionSource, type ChangeStatus, type Controller } from "../../core";
import { OverlayTrigger, overlayButtonStyle } from "../../native/presentation/overlay-trigger";
import { useOverlay, type OverlayOptions } from "../../native/presentation/use-overlay";
import type { OverlayChangeReason } from "../../native/presentation/overlay-backdrop";
import { useOverlayChoice } from "../../native/presentation/use-overlay-choice";
import { createParts, usePartStyles, useShallowStable, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { useTheme } from "../../theme";
import { DialogHost } from "../dialog/native-dialog";
import { actionSheetPrimitive, cancelAction, pressActionSheetChoice, type ActionSheetAction, type ActionSheetActions, type ActionSheetState } from "./primitive";

export type ActionSheetPart = (typeof actionSheetPrimitive.parts)[number];
export type ActionSheetVariant = "system";
export type ActionSheetSize = "system";
export type ActionSheetStyles = PartStyles<ActionSheetPart, ActionSheetVariant, ActionSheetSize, ActionSheetState>;

export type ActionSheetProps = OverlayOptions & {
  label: string;
  title: string;
  message?: string;
  actions: readonly ActionSheetAction[];
  styles?: ActionSheetStyles;
  api?: Controller<ActionSheetActions>;
  agentId?: string;
  children?: ReactNode;
};

type Instance = {
  props: ActionSheetProps;
  overlay: ReturnType<typeof useOverlay>;
  api: ActionSheetActions;
  style: PartStyleResolver<ActionSheetPart>;
};

const parts = createParts<ActionSheetPart, Instance>("ActionSheet");
const defaults: ActionSheetStyles = { trigger: overlayButtonStyle };

export function useActionSheetPart(props: PartProps<ActionSheetPart>, defaultPart: ActionSheetPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: ActionSheetProps) {
  const { tokens } = useTheme();
  const overlay = useShallowStable(useOverlay(props));
  const press = useOverlayChoice(
    (id, source) => overlay.isMounted()
      ? pressActionSheetChoice(
          { open: overlay.read(), disabled: !!props.disabled },
          props.actions.find((choice) => choice.id === id),
          source,
        )
      : "unavailable",
    overlay,
  );
  const cancel = useStableCallback(
    (source: ActionSource = "api", reason?: OverlayChangeReason): ChangeStatus => overlay.close(source, reason),
  );
  const api = useMemo(() => ({ open: overlay.open, cancel, press }), [overlay.open, cancel, press]);
  useLayoutEffect(() => props.api?.attach(api), [props.api, api]);
  const { style } = usePartStyles<ActionSheetPart, ActionSheetVariant, ActionSheetSize, ActionSheetState>(
    tokens, "system", "system", { open: overlay.visible, disabled: !!props.disabled }, defaults, props.styles, "actionSheet",
  );
  const instance = useShallowStable({ props: useShallowStable(props), overlay, api, style });
  return (
    <parts.Provider instance={instance}>
      {props.children ?? <><Trigger /><Content /></>}
      <SheetAgent instance={instance} />
    </parts.Provider>
  );
}

function SheetAgent({ instance, popup = false }: { instance: Instance; popup?: boolean }) {
  const { props, api, overlay } = instance;
  const actions = popup ? props.actions : undefined;
  const choices = useMemo(() => actions?.map((choice) => ({
    ...choice,
    destructive: choice.role === "destructive",
  })), [actions]);
  const press = useChoiceAction(choices, api.press);
  useAgentControl(props.agentId, {
    component: "ActionSheet",
    role: popup ? "dialog" : "button",
    name: popup ? props.title : props.label,
    text: popup ? props.message : undefined,
    state: { disabled: !!props.disabled },
    options: choices?.map(({ id, label }) => ({ key: id, name: label })),
    actions: popup
      ? { cancel: action(noArgs, (_, source) => overlay.settle(api.cancel(source), false, overlay.read)), press }
      : { open: action(noArgs, (_, source) => overlay.settle(api.open(source), true, overlay.read)) },
  });
  return null;
}

type TriggerProps = PartProps<ActionSheetPart> & { children?: string };

const Trigger = memo(function Trigger({ children, ...props }: TriggerProps) {
  const { instance } = parts.usePart(props, "trigger");
  const activate = useStableCallback(() => instance.api.open("user", "trigger"));
  return (
    <OverlayTrigger
      label={children ?? instance.props.label}
      disabled={!!instance.props.disabled}
      activate={activate}
      buttonRef={instance.overlay.bindAnchor}
      material
      resolved={useActionSheetPart(props, "trigger")}
    />
  );
});

const Content = memo(function Content(partProps: PartProps<ActionSheetPart>) {
  const { instance } = parts.usePart(partProps, "content");
  const { props, overlay, api } = instance;
  const theme = useTheme();
  const { layout, style } = useActionSheetPart(partProps, "content");
  const choices = useMemo(() => {
    const cancel = cancelAction(props.actions);
    return props.actions.filter((choice) => choice.role !== "cancel" || choice === cancel).map((choice) => ({
      id: choice.id,
      label: choice.label,
      disabled: !!(props.disabled || choice.disabled),
      destructive: choice.role === "destructive",
      cancel: choice.role === "cancel",
    }));
  }, [props.actions, props.disabled]);
  const onChoice = useStableCallback((id: string) => api.press(id, "user"));
  const onCancel = useStableCallback((reason: OverlayChangeReason) => api.cancel("user", reason));
  return (
    <AgentPresentation active={overlay.visible}>
      <DialogHost
        presentationMode="action-sheet"
        open={overlay.visible}
        custom={false}
        dark={theme.scheme === "dark"}
        animatePresentation={!theme.reducedMotion}
        title={props.title}
        message={props.message}
        cancelLabel=""
        returnFocus={overlay.anchor}
        choices={choices}
        onChoice={onChoice}
        onCancel={onCancel}
        layout={{ ...layout, position: "absolute", width: 0, height: 0 }}
        style={style}
      />
      {overlay.visible && <SheetAgent instance={instance} popup />}
    </AgentPresentation>
  );
});

export const ActionSheet = { Root, Trigger, Content };
