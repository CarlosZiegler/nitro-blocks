import { Children, memo, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import type { Controller } from "../../core";
import { Semantics } from "../../native/semantics";
import {
  createParts,
  usePartStyles,
  useShallowStable,
  type PartProps,
  type PartStyleResolver,
} from "../../parts";
import { useTheme } from "../../theme";
import {
  badgeAnchorLayout,
  badgePrimitive,
  normalizeBadgeCount,
  resolveBadgePartStyle,
  resolveBadgeText,
  type BadgeActions,
  type BadgeIntent,
  type BadgePart,
  type BadgePlacement,
  type BadgeSize,
  type BadgeState,
  type BadgeStyleContext,
  type BadgeStyles,
  type BadgeVariant,
} from "./primitive";

export type { BadgePart };

export type BadgeProps = Pick<SharedViewProps, "layout"> & {
  label?: string;
  count?: number;
  maxCount?: number;
  accessibilityLabel?: string;
  intent?: BadgeIntent;
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
  decorative?: boolean;
  styles?: BadgeStyles;
  api?: Controller<BadgeActions>;
  agentId?: string;
  children?: ReactNode;
};

export type BadgeAnchorProps = Pick<SharedViewProps, "layout"> & {
  placement?: BadgePlacement;
  children?: ReactNode;
};

type BadgeInstance = {
  context: BadgeStyleContext;
  style: PartStyleResolver<BadgePart>;
};

const parts = createParts<BadgePart, BadgeInstance>("Badge");

const styleDefaults: BadgeStyles = {
  root: (context) => resolveBadgePartStyle("root", context),
  dot: (context) => resolveBadgePartStyle("dot", context),
  label: (context) => resolveBadgePartStyle("label", context),
};

export function useBadgePart(props: PartProps<BadgePart>, defaultPart: BadgePart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function BadgeAgentNode({
  agentId,
  name,
  value,
  text,
}: {
  agentId?: string;
  name: string;
  value: string | number;
  text: string;
}) {
  useAgentControl(agentId, {
    component: "Badge",
    role: "status",
    name,
    value,
    text,
    actions: {},
  });
  return null;
}

function Root({
  label,
  count,
  maxCount = 99,
  accessibilityLabel,
  intent = "default",
  variant = "soft",
  size = "md",
  dot = false,
  decorative = false,
  styles,
  layout,
  api,
  agentId,
  children,
}: BadgeProps) {
  const { tokens } = useTheme();
  const normalizedCount = count === undefined ? undefined : normalizeBadgeCount(count);
  const { displayLabel, spokenLabel } = useMemo(
    () => resolveBadgeText({ label, count: normalizedCount, maxCount, accessibilityLabel }),
    [label, normalizedCount, maxCount, accessibilityLabel],
  );
  const state: BadgeState = useMemo(
    () => ({ displayLabel, spokenLabel, count: normalizedCount, hasDot: dot, intent }),
    [displayLabel, spokenLabel, normalizedCount, dot, intent],
  );
  const styled = usePartStyles(tokens, variant, size, state, styleDefaults, styles, "badge");

  const latestState = useRef(state);
  useLayoutEffect(() => {
    latestState.current = state;
  });
  const controller = useMemo<BadgeActions>(() => ({ getState: () => latestState.current }), []);
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  const instance = useShallowStable<BadgeInstance>({
    context: styled.context,
    style: styled.style,
  });
  const root = instance.style("root");

  return (
    <parts.Provider instance={instance}>
      {!decorative && spokenLabel ? (
        <BadgeAgentNode
          agentId={agentId}
          name={spokenLabel}
          value={normalizedCount ?? displayLabel}
          text={displayLabel}
        />
      ) : null}
      <View layout={{ ...root.layout, ...layout }} style={root.style}>
        <Semantics
          role={decorative ? undefined : "text"}
          label={decorative ? undefined : spokenLabel || undefined}
          accessibilityHidden={decorative}
          layout={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: root.layout?.gap,
          }}
        >
          {children ?? (
            <>
              {dot ? <Dot /> : null}
              <Label />
            </>
          )}
        </Semantics>
      </View>
    </parts.Provider>
  );
}

const Dot = memo(function Dot(props: PartProps<BadgePart>) {
  const { layout, style } = useBadgePart(props, "dot");
  return <View layout={layout} style={style} />;
});

const Label = memo(function Label({ children, ...props }: PartProps<BadgePart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "label");
  const content = children ?? instance.context.state.displayLabel;
  if (!content) return null;
  const { text, ...view } = instance.style(part);
  return (
    <Text {...view} {...text}>
      {content}
    </Text>
  );
});

/** Places the last child on a corner of the content in front of it. */
function Anchor({ placement = "top-end", children, layout }: BadgeAnchorProps) {
  const items = Children.toArray(children);
  const badge = items.length > 1 ? items[items.length - 1] : null;
  const content = badge ? items.slice(0, -1) : items;
  return (
    <View layout={{ alignSelf: "flex-start", ...layout }}>
      {content}
      {badge ? <View layout={badgeAnchorLayout(placement)}>{badge}</View> : null}
    </View>
  );
}

export const Badge = { Root, Dot, Label, Anchor };
