import { memo, useEffect, useRef, type ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { Text, View, type ColorValue, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import type { ActionDetails, Controller } from "../../core";
import { hasIcon, Icon } from "../../native/icon";
import { Semantics, announce } from "../../native/semantics";
import {
  createParts,
  usePartStyles,
  useShallowStable,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme } from "../../theme";
import {
  alertFallbackGlyph,
  alertPalette,
  alertPrimitive,
  alertSymbol,
  shouldAnnounceAlert,
  type AlertActions,
  type AlertIntent,
  type AlertSize,
  type AlertState,
  type AlertVariant,
} from "./primitive";
import { useAlertControl } from "./use-alert";

export type AlertPart = (typeof alertPrimitive.parts)[number];
type AlertStyles = PartStyles<AlertPart, AlertVariant, AlertSize, AlertState>;
type AlertStyleContext = StyleContext<AlertVariant, AlertSize, AlertState>;

export type AlertProps = Pick<SharedViewProps, "layout"> & {
  title: string;
  description?: string;
  intent?: AlertIntent;
  variant?: AlertVariant;
  symbol?: string;
  live?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  closeLabel?: string;
  action?: ReactNode;
  onClose?: (details: ActionDetails) => void;
  onAnnounce?: (message: string) => void;
  styles?: AlertStyles;
  api?: Controller<AlertActions>;
  agentId?: string;
  children?: ReactNode;
};

type AlertInstance = {
  context: AlertStyleContext;
  style: PartStyleResolver<AlertPart>;
  title: string;
  description?: string;
  symbol: string;
  closeLabel: string;
  action?: ReactNode;
  showClose: boolean;
  activateClose: (fromTouch: boolean) => void;
};

const parts = createParts<AlertPart, AlertInstance>("Alert");

const defaults: AlertStyles = {
  root: ({ tokens, variant, state }) => {
    const palette = alertPalette(state.intent, variant, tokens);
    return {
      layout: {
        gap: tokens.spacing.sm,
        padding: tokens.spacing.lg,
        borderWidth: variant === "outline" ? 1 : 0,
      },
      style: {
        background: palette.bg,
        borderColor: palette.border,
        cornerRadius: tokens.radius.card,
        cornerCurve: "continuous",
      },
    };
  },
  icon: ({ tokens, variant, state }) => ({
    layout: { width: 22, height: 22, marginTop: 1 },
    text: { color: alertPalette(state.intent, variant, tokens).icon },
  }),
  title: ({ tokens, variant, state }) => ({
    text: {
      ...textStyle(tokens, "subheadline", alertPalette(state.intent, variant, tokens).fg),
      fontWeight: "semibold",
    },
  }),
  description: ({ tokens, variant, state }) => ({
    text: textStyle(tokens, "footnote", alertPalette(state.intent, variant, tokens).fg),
  }),
  action: ({ tokens }) => ({ layout: { marginTop: tokens.spacing.sm } }),
  close: ({ tokens, variant, state }) => ({
    layout: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
    text: { color: alertPalette(state.intent, variant, tokens).fg },
  }),
};

export function useAlertPart(props: PartProps<AlertPart>, defaultPart: AlertPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  title,
  description,
  intent = "default",
  variant = "soft",
  symbol,
  live = false,
  open,
  defaultOpen,
  closeLabel = "Dismiss",
  action,
  onClose,
  onAnnounce,
  styles,
  layout,
  api,
  agentId,
  children,
}: AlertProps) {
  const { tokens } = useTheme();
  const control = useAlertControl({
    title,
    description,
    intent,
    live,
    open,
    defaultOpen,
    onClose,
    api,
    agentId,
  });
  const styled = usePartStyles(tokens, variant, "md", control.state, defaults, styles, "alert");
  const announced = useRef(false);
  useEffect(() => {
    if (!control.open) {
      announced.current = false;
      return;
    }
    if (!shouldAnnounceAlert(live, control.open, announced.current)) return;
    announced.current = true;
    const message = description ? `${title}. ${description}` : title;
    if (onAnnounce) onAnnounce(message);
    else announce(message);
  }, [live, control.open, title, description, onAnnounce]);

  const instance = useShallowStable<AlertInstance>({
    context: styled.context,
    style: styled.style,
    title,
    description,
    symbol: symbol ?? alertSymbol(intent),
    closeLabel,
    action,
    showClose: onClose !== undefined,
    activateClose: control.activateClose,
  });

  if (!control.open) return null;

  const root = instance.style("root");

  return (
    <parts.Provider instance={instance}>
      <AlertAgent
        agentId={agentId}
        title={title}
        description={description}
        hasCloseHandler={control.hasCloseHandler}
        dismiss={control.dismiss}
        settleChange={control.settleChange}
        read={control.read}
      />
      <View layout={{ ...root.layout, ...layout }} style={root.style}>
        {children ?? (
          <>
            <View layout={{ flexDirection: "row", alignItems: "flex-start", gap: tokens.spacing.sm }}>
              <Message>
                <Indicator />
                <View layout={{ flex: 1, gap: tokens.spacing.xxs }}>
                  <Title />
                  <Description />
                </View>
              </Message>
              {instance.showClose ? <CloseButton /> : null}
            </View>
            {action ? <Action>{action}</Action> : null}
          </>
        )}
      </View>
    </parts.Provider>
  );
}

function AlertAgent({
  agentId,
  title,
  description,
  hasCloseHandler,
  dismiss,
  settleChange,
  read,
}: {
  agentId?: string;
  title: string;
  description?: string;
  hasCloseHandler: () => boolean;
  dismiss: ReturnType<typeof useAlertControl>["dismiss"];
  settleChange: ReturnType<typeof useAlertControl>["settleChange"];
  read: () => boolean;
}) {
  const actions = { dismiss: action(noArgs, (_, source) => settleChange(dismiss(source), false, read)) };
  useAgentControl(agentId, {
    component: "Alert",
    role: "alert",
    name: title,
    text: description,
    get actions() {
      // The close control follows committed props even while React prepares an update.
      return hasCloseHandler() ? actions : undefined;
    },
  });
  return null;
}

function AlertGlyph({ symbol, size, color }: { symbol: string; size: number; color?: ColorValue }) {
  if (Platform.OS === "ios" || hasIcon(symbol)) return <Icon symbol={symbol} size={size} color={color} />;
  return (
    <Semantics accessibilityHidden>
      <Text color={color} fontSize={size} fontWeight="semibold" textAlign="center">
        {alertFallbackGlyph(symbol)}
      </Text>
    </Semantics>
  );
}

/** Groups the title and description as one alert, for the default layout and custom children. */
const Message = memo(function Message({ children }: { children?: ReactNode }) {
  const { instance } = parts.usePart({}, "root");
  const { tokens } = useTheme();
  const contentLayout = { flexDirection: "row", alignItems: "flex-start", gap: tokens.spacing.md } as const;
  const hideVisualContent = Platform.OS === "android";
  return (
    <Semantics
      role="alert"
      label={instance.title}
      value={instance.description}
      layout={{ flex: 1, ...contentLayout }}
    >
      {hideVisualContent ? (
        <Semantics accessibilityHidden layout={{ flex: 1, ...contentLayout }}>
          {children}
        </Semantics>
      ) : (
        children
      )}
    </Semantics>
  );
});

const Indicator = memo(function Indicator(props: PartProps<AlertPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "icon");
  const { layout, text } = instance.style(part);
  return (
    <View layout={layout}>
      {props.children ?? <AlertGlyph symbol={instance.symbol} size={22} color={text?.color} />}
    </View>
  );
});

const Title = memo(function Title({ children, ...props }: PartProps<AlertPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "title");
  const { text } = instance.style(part);
  return <Text {...text}>{children ?? instance.title}</Text>;
});

const Description = memo(function Description({
  children,
  ...props
}: PartProps<AlertPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "description");
  const content = children ?? instance.description;
  if (!content) return null;
  const { text } = instance.style(part);
  return <Text {...text}>{content}</Text>;
});

const Action = memo(function Action({ children, ...props }: PartProps<AlertPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "action");
  const content = children ?? instance.action;
  if (!content) return null;
  const { layout, style } = instance.style(part);
  return (
    <View layout={layout} style={style}>
      {content}
    </View>
  );
});

const CloseButton = memo(function CloseButton(props: PartProps<AlertPart>) {
  const { instance, part } = parts.usePart(props, "close");
  const { layout, text } = instance.style(part);
  if (!instance.showClose) return null;
  return (
    <Semantics
      role="button"
      label={instance.closeLabel}
      onActivateWithOrigin={instance.activateClose}
      layout={layout}
    >
      <AlertGlyph symbol="xmark" size={16} color={text?.color} />
    </Semantics>
  );
});

export const Alert = { Root, Message, Indicator, Title, Description, Action, CloseButton };
