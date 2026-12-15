import { memo, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { MaterialView } from "../../native/material";
import { impact } from "../../native/actions/haptics";
import { OverlayTrigger, overlayButtonStyle } from "../../native/presentation/overlay-trigger";
import { Text, View } from "nitro-ui-renderer";
import { action, AgentPresentation, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller, type ValueOptions } from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { useSettleChange, type SettleChange } from "../../core/use-settle-change";
import { Semantics } from "../../native/semantics";
import {
  createParts,
  usePartStyles,
  useShallowStable,
  type PartStyleResolver,
  type PartProps,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme } from "../../theme";
import { createSheetController } from "./controller";
import {
  sheetPrimitive,
  type SheetActions,
  type SheetPresentation,
  type SheetState,
} from "./primitive";

export type SheetPart = (typeof sheetPrimitive.parts)[number];
export type SheetStyles = PartStyles<SheetPart, SheetPresentation["variant"], "system", SheetState>;
export type SheetProps = Omit<ValueOptions<boolean>, "onValueCommit"> & {
  label: string;
  title: string;
  closeLabel: string;
  route: { open(): void; close(): void };
  variant?: SheetPresentation["variant"];
  styles?: SheetStyles;
  api?: Controller<SheetActions>;
  agentId?: string;
  children: ReactNode;
};
type Instance = {
  context: StyleContext<SheetPresentation["variant"], "system", SheetState>;
  props: SheetProps;
  style: PartStyleResolver<SheetPart>;
  api: SheetActions;
  read(): boolean;
  settleChange: SettleChange;
  nativeDismiss(): void;
};
const parts = createParts<SheetPart, Instance>("Sheet");
const defaults: SheetStyles = {
  trigger: overlayButtonStyle,
  close: ({ tokens }) => overlayButtonStyle({ tokens, state: { disabled: false } }),
  content: ({ tokens }) => ({
    layout: { flex: 1, padding: tokens.spacing.xl, gap: tokens.spacing.md },
    style: { background: tokens.colors.overlay },
  }),
  title: ({ tokens }) => ({
    text: textStyle(tokens, "title2", tokens.colors.overlayForeground),
  }),
  handle: ({ tokens }) => ({
    layout: {
      width: 40,
      height: 12,
      alignSelf: "center",
      alignItems: "center",
      justifyContent: "center",
      marginBottom: tokens.spacing.sm,
    },
    style: { cornerRadius: tokens.radius.pill, cornerCurve: "continuous" },
  }),
  footer: ({ tokens }) => ({ layout: { gap: tokens.spacing.sm } }),
};

export function useSheetPart(props: PartProps<SheetPart>, defaultPart: SheetPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: SheetProps) {
  const { tokens } = useTheme();
  const settleChange = useSettleChange();
  const current = useRef(props);
  const [, refresh] = useReducer((revision: number) => revision + 1, 0);
  const [controller] = useState(() => createSheetController(
    () => current.current, refresh, settleChange, () => impact("light"),
  ));
  const localOpen = useValueSnapshot(controller.snapshot);
  const open = props.value ?? localOpen;
  useLayoutEffect(() => controller.mount(), [controller]);
  useLayoutEffect(() => {
    current.current = props;
    controller.sync(open);
  });
  useLayoutEffect(() => props.api?.attach(controller.api), [props.api, controller]);
  const appearance = usePartStyles<SheetPart, SheetPresentation["variant"], "system", SheetState>(
    tokens, props.variant ?? "half", "system", { open, disabled: !!props.disabled }, defaults, props.styles, "sheet",
  );
  const instance = useShallowStable({
    ...controller,
    props: useShallowStable(props),
    settleChange,
    ...appearance,
  } satisfies Instance);
  return <parts.Provider instance={instance}>{props.children}</parts.Provider>;
}

type TextPartProps = PartProps<SheetPart> & { children?: string };

function Trigger({ children, ...props }: TextPartProps) {
  const { instance } = parts.usePart(props, "trigger");
  const {
    context: { state },
    api,
    read,
    settleChange,
    props: { label, agentId },
  } = instance;
  const appearance = useSheetPart(props, "trigger");
  const activate = useStableCallback(() => {
    if (!read()) api.open("user");
  });
  const name = children ?? label;
  useAgentControl(agentId, {
    component: "Sheet",
    role: "button",
    name,
    state: { disabled: state.disabled },
    actions: { open: action(noArgs, (_, source) => settleChange(api.open(source), true, read)) },
  });
  return <OverlayTrigger label={name} disabled={state.disabled} activate={activate} resolved={appearance} material />;
}

function Content({ children, ...props }: PartProps<SheetPart> & { children: ReactNode }) {
  const { instance } = parts.usePart(props, "content");
  const { nativeDismiss } = instance;
  const { layout, style } = useSheetPart(props, "content");
  useLayoutEffect(
    () => () => {
      queueMicrotask(nativeDismiss);
    },
    [nativeDismiss],
  );
  return (
    <AgentPresentation>
      <SheetAgent instance={instance} />
      <View layout={layout} style={style}>
        {children}
      </View>
    </AgentPresentation>
  );
}

function SheetAgent({ instance }: { instance: Instance }) {
  const { api, props, read, settleChange } = instance;
  useAgentControl(props.agentId, {
    component: "Sheet",
    role: "dialog",
    name: props.title,
    actions: { close: action(noArgs, (_, source) => settleChange(api.close(source), false, read)) },
  });
  return null;
}

function Handle(props: PartProps<SheetPart>) {
  const { tokens } = useTheme();
  const { layout, style } = useSheetPart(props, "handle");
  return (
    <MaterialView layout={layout} style={style} fallback={{ background: tokens.colors.overlay }}>
      <View
        layout={{ width: 24, height: 3 }}
        style={{ background: tokens.colors.muted, cornerRadius: tokens.radius.full }}
      />
    </MaterialView>
  );
}

function Title({ children, ...props }: TextPartProps) {
  const { instance } = parts.usePart(props, "title");
  const { text, ...view } = useSheetPart(props, "title");
  const title = children ?? instance.props.title;
  return (
    <Semantics role="text" label={title} heading {...view}>
      <Text {...text}>{title}</Text>
    </Semantics>
  );
}

function Footer({ children, ...props }: PartProps<SheetPart> & { children: ReactNode }) {
  const { layout, style } = useSheetPart(props, "footer");
  return (
    <View layout={layout} style={style}>
      {children}
    </View>
  );
}

const Close = memo(function Close({ children, ...props }: TextPartProps) {
  const { instance } = parts.usePart(props, "close");
  const { text, ...view } = useSheetPart(props, "close");
  const name = children ?? instance.props.closeLabel;
  const { api, read, settleChange } = instance;
  const activate = useStableCallback(() => api.close("user"));
  useAgentControl(instance.props.agentId, {
    component: "Sheet",
    role: "button",
    name,
    actions: { close: action(noArgs, (_, source) => settleChange(api.close(source), false, read)) },
  });
  return (
    <Semantics role="button" label={name} onActivate={activate} {...view}>
      <Text {...text}>{name}</Text>
    </Semantics>
  );
});

export const Sheet = { Root, Trigger, Content, Title, Handle, Footer, Close };
