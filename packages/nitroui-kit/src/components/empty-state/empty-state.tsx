import { memo, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { Text, View, type ColorValue, type SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import type { Controller } from "../../core";
import { hasIcon, Icon } from "../../native/icon";
import { Semantics } from "../../native/semantics";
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
  emptyStateDescriptionLayout,
  emptyStateFallbackGlyph,
  emptyStateMetrics,
  emptyStatePrimitive,
  type EmptyStateActions,
  type EmptyStateSize,
  type EmptyStateState,
  type EmptyStateVariant,
} from "./primitive";

export type EmptyStatePart = (typeof emptyStatePrimitive.parts)[number];
type EmptyStyles = PartStyles<EmptyStatePart, EmptyStateVariant, EmptyStateSize, EmptyStateState>;
type EmptyStyleContext = StyleContext<EmptyStateVariant, EmptyStateSize, EmptyStateState>;

export type EmptyStateProps = Pick<SharedViewProps, "layout"> & {
  title: string;
  description?: string;
  symbol?: string;
  size?: EmptyStateSize;
  primary?: ReactNode;
  secondary?: ReactNode;
  styles?: EmptyStyles;
  api?: Controller<EmptyStateActions>;
  agentId?: string;
  children?: ReactNode;
};

type EmptyInstance = {
  context: EmptyStyleContext;
  style: PartStyleResolver<EmptyStatePart>;
  title: string;
  description?: string;
  symbol: string;
  primary?: ReactNode;
  secondary?: ReactNode;
};

const parts = createParts<EmptyStatePart, EmptyInstance>("EmptyState");

const defaults: EmptyStyles = {
  root: ({ tokens, size }) => ({
    layout: {
      alignItems: "center",
      justifyContent: "center",
      gap: size === "compact" ? tokens.spacing.sm : tokens.spacing.md,
      paddingVertical: size === "compact" ? tokens.spacing.lg : tokens.spacing.xxxl,
      paddingHorizontal: tokens.spacing.lg,
    },
  }),
  icon: ({ tokens, size }) => {
    const metrics = emptyStateMetrics(size);
    return {
      layout: {
        width: metrics.tile,
        height: metrics.tile,
        alignItems: "center",
        justifyContent: "center",
      },
      style: {
        background: tokens.colors.accentSoft,
        cornerRadius: tokens.radius.lg,
        cornerCurve: "continuous",
      },
      text: { color: tokens.colors.accentSoftForeground, fontSize: metrics.icon },
    };
  },
  title: ({ tokens, size }) => ({
    text: {
      ...textStyle(tokens, emptyStateMetrics(size).title, tokens.colors.foreground),
      textAlign: "center",
    },
  }),
  description: ({ tokens, size }) => ({
    layout: emptyStateDescriptionLayout(),
    text: {
      ...textStyle(tokens, emptyStateMetrics(size).body, tokens.colors.muted),
      textAlign: "center",
    },
  }),
  actions: ({ tokens }) => ({
    layout: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: tokens.spacing.sm,
      marginTop: tokens.spacing.sm,
    },
  }),
  primary: () => ({}),
  secondary: () => ({}),
};

export function useEmptyStatePart(props: PartProps<EmptyStatePart>, defaultPart: EmptyStatePart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  title,
  description,
  symbol = "tray",
  size = "regular",
  primary,
  secondary,
  styles,
  layout,
  api,
  agentId,
  children,
}: EmptyStateProps) {
  const { tokens } = useTheme();
  const state: EmptyStateState = useMemo(() => ({ size }), [size]);
  const styled = usePartStyles(tokens, "plain", size, state, defaults, styles, "emptyState");
  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  });
  const controller = useMemo<EmptyStateActions>(() => ({ getState: () => latest.current }), []);
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  useAgentControl(agentId, {
    component: "EmptyState",
    role: "text",
    name: title,
    text: description,
    actions: {},
  });

  const instance = useShallowStable<EmptyInstance>({
    context: styled.context,
    style: styled.style,
    title,
    description,
    symbol,
    primary,
    secondary,
  });
  const root = instance.style("root");

  return (
    <parts.Provider instance={instance}>
      <Semantics role="group" layout={{ ...root.layout, ...layout }} style={root.style}>
        {children ?? (
          <>
            <IconTile />
            <Title />
            <Description />
            {primary || secondary ? (
              <Actions>
                {primary ? <Primary>{primary}</Primary> : null}
                {secondary ? <Secondary>{secondary}</Secondary> : null}
              </Actions>
            ) : null}
          </>
        )}
      </Semantics>
    </parts.Provider>
  );
}

function TileGlyph({ symbol, size, color }: { symbol: string; size?: number; color?: ColorValue }) {
  if (Platform.OS === "ios" || hasIcon(symbol)) return <Icon symbol={symbol} size={size} color={color} />;
  return (
    <Semantics accessibilityHidden>
      <Text color={color} fontSize={size} fontWeight="semibold" textAlign="center">
        {emptyStateFallbackGlyph(symbol)}
      </Text>
    </Semantics>
  );
}

const IconTile = memo(function IconTile({
  children,
  ...props
}: PartProps<EmptyStatePart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "icon");
  const { layout, style, text } = instance.style(part);
  return (
    <View layout={layout} style={style}>
      {children ?? <TileGlyph symbol={instance.symbol} size={text?.fontSize} color={text?.color} />}
    </View>
  );
});

const Title = memo(function Title({ children, ...props }: PartProps<EmptyStatePart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "title");
  const { text, layout, style } = instance.style(part);
  const content = children ?? instance.title;
  const visual = <Text {...text}>{content}</Text>;
  return (
    <Semantics heading role="text" label={content} layout={layout} style={style}>
      {Platform.OS === "android" ? <Semantics accessibilityHidden>{visual}</Semantics> : visual}
    </Semantics>
  );
});

const Description = memo(function Description({ children, ...props }: PartProps<EmptyStatePart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "description");
  const content = children ?? instance.description;
  if (!content) return null;
  const { text, layout, style } = instance.style(part);
  return (
    <View layout={layout} style={style}>
      <Text {...text}>{content}</Text>
    </View>
  );
});

const Actions = memo(function Actions({ children, ...props }: PartProps<EmptyStatePart> & { children?: ReactNode }) {
  const { layout, style } = useEmptyStatePart(props, "actions");
  return (
    <View layout={layout} style={style}>
      {children}
    </View>
  );
});

const Primary = memo(function Primary({ children, ...props }: PartProps<EmptyStatePart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "primary");
  const content = children ?? instance.primary;
  if (content == null || typeof content === "boolean" || content === "") return null;
  const { layout, style } = instance.style(part);
  return (
    <View layout={layout} style={style}>
      {content}
    </View>
  );
});

const Secondary = memo(function Secondary({ children, ...props }: PartProps<EmptyStatePart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "secondary");
  const content = children ?? instance.secondary;
  if (content == null || typeof content === "boolean" || content === "") return null;
  const { layout, style } = instance.style(part);
  return (
    <View layout={layout} style={style}>
      {content}
    </View>
  );
});

export const EmptyState = { Root, Icon: IconTile, Title, Description, Actions, Primary, Secondary };
