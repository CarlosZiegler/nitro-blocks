import { memo, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { TapGestureRecognizer, View } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type ActionDetails, type ActionSource, type Controller } from "../../core";
import { impact } from "../../native/actions/haptics";
import { descriptionStyle, labelStyle } from "../../native/editing/field-styles";
import { FieldText } from "../../native/editing/field-text";
import { useShownText, useSpokenText, type ShowText } from "../../native/editing/use-text-editor";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, useShallowStable, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { useTheme } from "../../theme";
import { controlFieldPrimitive, pressControlField, pressControlFieldHandler,
  type ControlFieldActions, type ControlFieldState, type ControlFieldTarget,
} from "./primitive";

export type ControlFieldPart = (typeof controlFieldPrimitive.parts)[number];
export type ControlFieldVariant = "default";
export type ControlFieldSize = "md";
type Styles = PartStyles<ControlFieldPart, ControlFieldVariant, ControlFieldSize, ControlFieldState>;

export type ControlFieldControlProps = { label: string; hint?: string; disabled: boolean };
type RenderControl = (props: ControlFieldControlProps) => ReactNode;

export type ControlFieldProps = {
  label: string;
  description?: string;
  disabled?: boolean;
  onPress?: (details: ActionDetails) => void;
  controlApi?: ControlFieldTarget;
  api?: Controller<ControlFieldActions>;
  agentId?: string;
  styles?: Styles;
} & ({ control: RenderControl; children?: never } | { control?: never; children: ReactNode });

const defaults: Styles = {
  root: ({ tokens }) => ({ layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.md, minHeight: 44 } }),
  leading: ({ tokens }) => ({ layout: { flex: 1, justifyContent: "center", gap: tokens.spacing.xxs, minHeight: 44 } }),
  label: ({ tokens, state }) => labelStyle({ tokens, state: { ...state, invalid: false } }),
  description: descriptionStyle,
  control: () => ({ layout: { flexShrink: 0, justifyContent: "center" } }),
};

type Instance = {
  style: PartStyleResolver<ControlFieldPart>;
  info: ControlFieldControlProps;
  rootText: { label: string; description?: string };
  show: ShowText;
  onActivate?: () => void;
  gesture: TapGestureRecognizer[];
};
const parts = createParts<ControlFieldPart, Instance>("ControlField");

export function useControlFieldPart(props: PartProps<ControlFieldPart>, defaultPart: ControlFieldPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

const noGestures: TapGestureRecognizer[] = [];

const Root = memo(function Root(props: ControlFieldProps) {
  const { tokens } = useTheme();
  const disabled = props.disabled ?? false;
  const hasHandler = Boolean(props.onPress);
  const actionable = hasHandler || Boolean(props.controlApi);
  const { hint, shownLabel, show } = useSpokenText({ hint: props.description });
  const info = useShallowStable({ label: shownLabel ?? props.label, hint, disabled });
  const rootText = useShallowStable({ label: props.label, description: props.description });
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const press = useStableCallback((source: ActionSource = "api") =>
    mounted.current ? pressControlField(props, source) : "unavailable");
  const actions = useMemo(() => ({ press }), [press]);
  useLayoutEffect(() => props.api?.attach(actions), [props.api, actions]);
  const handleTap = useStableCallback(() => {
    if (press("user") === "accepted" && props.onPress) impact("light");
  });
  const gesture = useMemo(() => {
    if (disabled || !actionable || hasHandler) return noGestures;
    const tap = new TapGestureRecognizer();
    tap.onTap = handleTap;
    return [tap];
  }, [actionable, disabled, hasHandler, handleTap]);
  const pressHandler = useStableCallback((source: ActionSource) =>
    mounted.current ? pressControlFieldHandler(props, source) : "unavailable");
  const agentActions = useMemo(() => ({ press: action(noArgs, (_, source) => pressHandler(source)) }), [pressHandler]);
  useAgentControl(props.agentId, {
    component: "ControlField", role: "group", name: info.label, text: info.hint,
    state: { disabled }, actions: hasHandler ? agentActions : undefined,
  });
  const { style } = usePartStyles<ControlFieldPart, ControlFieldVariant, ControlFieldSize, ControlFieldState>(
    tokens, "default", "md", { actionable, disabled }, defaults, props.styles, "controlField",
  );
  const instance = useShallowStable({ style, info, rootText, show, gesture, onActivate: hasHandler ? handleTap : undefined });
  const root = style("root");
  return (
    <parts.Provider instance={instance}>
      <Semantics role="group" layout={root.layout} style={root.style}>
        {props.children ?? <><Leading /><Control>{props.control}</Control></>}
      </Semantics>
    </parts.Provider>
  );
});

const Leading = memo(function Leading({ children, ...props }: PartProps<ControlFieldPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "leading");
  const { layout, style } = instance.style(part);
  const content = children ?? <><Label /><Description /></>;
  if (instance.onActivate) {
    const { label, hint, disabled } = instance.info;
    return <Semantics role="button" label={label} hint={hint} disabled={disabled}
      onActivate={instance.onActivate} layout={layout} style={style}>{content}</Semantics>;
  }
  return (
    <View layout={layout} style={style} gestureRecognizers={instance.gesture}>
      {content}
    </View>
  );
});

const Label = memo(function Label({ children, ...props }: PartProps<ControlFieldPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "label");
  useShownText(instance.show, "label", children);
  return <FieldText part={instance.style(part)}>{children ?? instance.rootText.label}</FieldText>;
});

const Description = memo(function Description({ children, ...props }: PartProps<ControlFieldPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "description");
  useShownText(instance.show, "hint", children);
  const content = children ?? instance.rootText.description;
  return content ? <FieldText part={instance.style(part)}>{content}</FieldText> : null;
});

const Control = memo(function Control({ children, ...props }: PartProps<ControlFieldPart> & { children?: RenderControl }) {
  const { instance, part } = parts.usePart(props, "control");
  const { layout, style } = instance.style(part);
  return <View layout={layout} style={style}>{children?.(instance.info)}</View>;
});

export const ControlField = { Root, Leading, Label, Description, Control };
