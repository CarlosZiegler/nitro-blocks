import { Platform } from "nitro-ui-core";
import { nativeLabelStyle } from "../../theme/type-style";
import { memo, useMemo, useReducer, type ReactNode } from "react";
import { processColor, Text, View } from "nitro-ui-renderer";
import { action, AgentPresentation, noArgs, useAgentControl } from "../../agent";
import { useChoiceAction } from "../../agent/choice-action";
import { useStableCallback, type Controller } from "../../core";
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
import { impact } from "../../native/actions/haptics";
import { MaterialView } from "../../native/material";
import { overlayButtonStyle } from "../../native/presentation/overlay-trigger";
import { menuNodes } from "./menu-nodes";
import { MenuHost } from "./native-menu";
import type { NativeMenu } from "./NativeMenu.nitro";
import {
  menuActions,
  menuPrimitive,
  type MenuActions,
  type MenuGroup,
  type MenuState,
} from "./primitive";

import { useMenu } from "./use-menu";
import { hostFontSize } from "../../theme/dynamic-type";

export type MenuPart = (typeof menuPrimitive.parts)[number];
export type MenuVariant = "tap" | "long-press";
export type MenuSize = "system";
export type MenuStyles = PartStyles<MenuPart, MenuVariant, MenuSize, MenuState>;
export type MenuProps = {
  label: string;
  name: string;
  cancelLabel: string;
  groups: readonly MenuGroup[];
  disabled?: boolean;
  styles?: MenuStyles;
  api?: Controller<MenuActions>;
  agentId?: string;
  children?: ReactNode;
} & ({ variant?: "tap" } | { variant: "long-press"; contextLabel: string });

type Instance = {
  context: StyleContext<MenuVariant, MenuSize, MenuState>;
  props: MenuProps;
  style: PartStyleResolver<MenuPart>;
  api: MenuActions;
  bindTrigger(view: NativeMenu | null): void;
  bindContext(view: NativeMenu | null): void;
  setOpen(open: boolean): void;
};
const parts = createParts<MenuPart, Instance>("Menu");
const defaults: MenuStyles = {
  trigger: ({ tokens }) => ({
    ...overlayButtonStyle({ tokens, state: { disabled: false } }),
    text: nativeLabelStyle(tokens, "headline", Platform.OS, tokens.colors.defaultForeground),
  }),
  content: ({ tokens }) => ({ layout: { gap: tokens.spacing.sm } }),
  label: ({ tokens }) => ({
    text: textStyle(tokens, "body"),
  }),
  item: ({ tokens }) => ({
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
  separator: ({ tokens }) => ({
    layout: { height: 1 },
    style: { background: tokens.colors.separator },
  }),
};

export function useMenuPart(props: PartProps<MenuPart>, defaultPart: MenuPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: MenuProps) {
  const { tokens } = useTheme();
  const { api, bindTrigger, bindContext, setOpen, open } = useMenu(props);
  const variant = props.variant ?? "tap";
  const state = { open, disabled: !!props.disabled };
  const appearance = usePartStyles<MenuPart, MenuVariant, MenuSize, MenuState>(
    tokens, variant, "system", state, defaults, props.styles, "menu",
  );
  const instance = useShallowStable({
    props: useShallowStable(props),
    ...appearance,
    api,
    bindTrigger,
    bindContext,
    setOpen,
  } satisfies Instance);
  return (
    <parts.Provider instance={instance}>
      {props.children ?? (
        <Content>
          {variant === "long-press" && <ContextTrigger />}
          <Trigger />
        </Content>
      )}
      <MenuAgent instance={instance} />
      {state.open && (
        <AgentPresentation>
          <MenuAgent instance={instance} popup />
        </AgentPresentation>
      )}
    </parts.Provider>
  );
}

function MenuAgent({ instance, popup = false }: { instance: Instance; popup?: boolean }) {
  const {
    props,
    api,
    context: { state },
  } = instance;
  const groups = props.groups;
  const items = useMemo(() => menuActions(groups), [groups]);
  const press = useChoiceAction(items, api.press);
  useAgentControl(props.agentId, {
    component: "Menu",
    role: popup ? "menu" : "button",
    name: popup ? props.name : props.label,
    state: { disabled: state.disabled },
    options: popup
      ? items.filter((item) => !item.disabled).map(({ id, label }) => ({ key: id, name: label }))
      : undefined,
    actions: popup
      ? { press, close: action(noArgs, (_, source) => api.close(source)) }
      : { open: action(noArgs, (_, source) => api.open(source)) },
  });
  return null;
}

type TextPartProps = PartProps<MenuPart> & { children?: string };

const NativeTrigger = memo(function NativeTrigger({
  children,
  contextTrigger,
  ...props
}: TextPartProps & { contextTrigger: boolean }) {
  const [, remeasure] = useReducer((revision: number) => revision + 1, 0);
  const { instance } = parts.usePart(props, "trigger");
  const { layout, style, text } = useMenuPart(props, "trigger");
  const { scheme, reducedMotion, tokens } = useTheme();
  const { props: menu, api, bindContext, bindTrigger, setOpen } = instance;
  const label = contextTrigger && menu.variant === "long-press" ? menu.contextLabel : menu.label;
  const nodes = useMemo(() => menuNodes(menu.groups), [menu.groups]);
  const onShow = useStableCallback(() => {
    if (!instance.context.state.open) impact("light");
    setOpen(true);
  });
  const onDismiss = useStableCallback(() => setOpen(false));
  const onPressItem = useStableCallback((id: string) => api.press(id, "user"));
  const { background, opacity, ...chrome } = style ?? {};
  const {
    padding, paddingHorizontal, paddingVertical, paddingTop, paddingRight, paddingBottom, paddingLeft,
    ...triggerLayout
  } = layout ?? {};
  return (
    <View layout={triggerLayout} style={{ opacity }}>
      <MaterialView
        isUserInteractionEnabled={false}
        layout={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
        style={chrome}
        fallback={{ background: background ?? tokens.colors.default }}
      />
      <MenuHost
        ref={contextTrigger ? bindContext : bindTrigger}
        label={children ?? label}
        name={menu.name}
        cancelLabel={menu.cancelLabel}
        contextTrigger={contextTrigger}
        disabled={!!menu.disabled}
        dark={scheme === "dark"}
        textColor={text?.color === undefined ? undefined : processColor(text.color)}
        onIntrinsicSizeChange={remeasure}
        fontAsset={text?.font}
        fontWeight={text?.fontWeight}
        fontSize={hostFontSize(text) ?? 17}
        nodes={nodes}
        animatePresentation={!reducedMotion}
        layout={{
          flexGrow: 1, flexShrink: 1, alignSelf: "stretch",
          padding, paddingHorizontal, paddingVertical, paddingTop, paddingRight, paddingBottom, paddingLeft,
        }}
        onShow={onShow}
        onDismiss={onDismiss}
        onPressItem={onPressItem}
      />
    </View>
  );
});

function Trigger(props: TextPartProps) {
  return <NativeTrigger {...props} contextTrigger={false} />;
}
function ContextTrigger(props: TextPartProps) {
  return <NativeTrigger {...props} contextTrigger />;
}

function Content({ children, ...props }: PartProps<MenuPart> & { children: ReactNode }) {
  const { layout, style } = useMenuPart(props, "content");
  return (
    <View layout={layout} style={style}>
      {children}
    </View>
  );
}
function Group({ children, ...props }: PartProps<MenuPart> & { children: ReactNode }) {
  const { layout, style } = useMenuPart(props, "group");
  return (
    <View layout={layout} style={style}>
      {children}
    </View>
  );
}
function Label({ children, ...props }: TextPartProps & { children: string }) {
  const { text, ...view } = useMenuPart(props, "label");
  return (
    <Text {...view} {...text}>
      {children}
    </Text>
  );
}
function Item({ children, ...props }: TextPartProps & { children: string }) {
  const { text, ...view } = useMenuPart(props, "item");
  return (
    <Text {...view} {...text}>
      {children}
    </Text>
  );
}
function Separator(props: PartProps<MenuPart>) {
  const { layout, style } = useMenuPart(props, "separator");
  return <View layout={layout} style={style} />;
}

export const Menu = { Root, Trigger, ContextTrigger, Content, Group, Item, Label, Separator };
