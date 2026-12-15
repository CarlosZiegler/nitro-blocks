import { useLayoutEffect, useMemo, useRef } from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { action, useAgentControl } from "../../agent";
import {
  activate,
  useStableCallback,
  type ActionDetails,
  type ActionSource,
  type Controller,
} from "../../core";
import { ActivityListHost } from "../../native/fintech/hosts";
import type { NativeActivityList } from "../../native/fintech/NativeActivityList.nitro";
import { fintechLanguage } from "../../native/fintech/locale";
import { usePartStyles, type PartStyles } from "../../parts";
import { motionDuration, textStyle, useTheme } from "../../theme";
import { createActivityData } from "./data";
import { activityLabels } from "./labels";
import {
  type activityListPrimitive,
  type ActivityItem,
  type ActivityListActions,
  type ActivityListState,
  type ActivitySection,
} from "./primitive";

export type ActivityListPart = (typeof activityListPrimitive.parts)[number];
export type ActivityListStyles = PartStyles<ActivityListPart, "default", "md", ActivityListState>;
export interface ActivityListProps extends Pick<SharedViewProps, "layout"> {
  label: string;
  /** Ordered date sections and ordered transaction rows. The list owns its scroll viewport. */
  sections: readonly ActivitySection[];
  locale?: string;
  loading?: boolean;
  disabled?: boolean;
  emptyLabel: string;
  loadingLabel?: string;
  onSelect?(item: ActivityItem, details: ActionDetails & { reason: "select" }): void;
  /** Fires once per loaded tail when its last few rows enter the viewport. */
  onEndReached?(details: { source: "user"; reason: "end-reached" }): void;
  api?: Controller<ActivityListActions>;
  agentId?: string;
  styles?: ActivityListStyles;
}

const defaults: ActivityListStyles = {
  root: ({ tokens }) => ({
    layout: { minHeight: 160 },
    style: {
      background: tokens.colors.surface,
      cornerRadius: tokens.radius.card,
      overflow: "hidden",
    },
  }),
  list: () => ({ layout: { flex: 1, minHeight: 160 } }),
  placeholder: ({ tokens }) => ({
    layout: { padding: tokens.spacing.lg },
    text: textStyle(tokens, "callout", tokens.colors.muted),
  }),
};

function Root({ locale = "en", ...props }: ActivityListProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const reference = useRef<NativeActivityList>(null);
  const data = useMemo(() => createActivityData(props.sections, locale), [locale, props.sections]);
  const select = useStableCallback((id: string, source: ActionSource = "api") => {
    const item = data.index.get(id);
    return activate(
      !!props.disabled || !!props.loading,
      source,
      item && props.onSelect
        ? (details) => props.onSelect?.(item, Object.assign(details, { reason: "select" as const }))
        : undefined,
    );
  });
  const scrollTo = useStableCallback((id: string) => {
    if (props.loading) return "disabled";
    return reference.current?.scrollTo(id, !theme.reducedMotion) ? "accepted" : "unavailable";
  });
  const actions = useMemo<ActivityListActions>(() => ({ select, scrollTo }), [select, scrollTo]);
  useLayoutEffect(() => props.api?.attach(actions), [props.api, actions]);
  const agentActions = useMemo(
    () => ({
      scrollTo: action((id): id is string => typeof id === "string", actions.scrollTo),
      ...(props.onSelect
        ? { select: action((id): id is string => typeof id === "string", actions.select) }
        : {}),
    }),
    [actions, props.onSelect],
  );
  useAgentControl(props.agentId, {
    component: "ActivityList",
    role: "list",
    name: props.label,
    value: data.index.size,
    state: { disabled: props.disabled, busy: props.loading },
    actions: agentActions,
  });

  const state = {
    empty: data.index.size === 0,
    loading: !!props.loading,
    disabled: !!props.disabled,
  };
  const { style } = usePartStyles(tokens, "default", "md", state, defaults, props.styles);
  const root = style("root");
  const list = style("list");
  const placeholder = style("placeholder");
  const loadingLabel = props.loadingLabel ?? activityLabels[fintechLanguage(locale)].loading;
  const onSelect = useStableCallback((id: string) => {
    select(id, "user");
  });
  const onEndReached = useStableCallback(() => {
    if (!props.loading && !props.disabled)
      props.onEndReached?.({ source: "user", reason: "end-reached" });
  });
  const pressRelease = motionDuration(theme, "stateChange");
  const appearance = useMemo(
    () => ({
      label: props.label,
      background: tokens.colors.surface,
      foreground: tokens.colors.foreground,
      muted: tokens.colors.muted,
      surface: tokens.colors.default,
      separator: tokens.colors.separator,
      success: tokens.colors.success,
      warning: tokens.colors.warning,
      danger: tokens.colors.danger,
      highlightOpacity: tokens.motion.highlightOpacity,
      pressRelease,
    }),
    [props.label, tokens, pressRelease],
  );
  return (
    <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
      {state.empty ? (
        <Text layout={placeholder.layout} {...placeholder.text}>
          {state.loading ? loadingLabel : props.emptyLabel}
        </Text>
      ) : (
        <ActivityListHost
          ref={reference}
          layout={list.layout}
          style={list.style}
          appearance={appearance}
          sections={data.sections}
          onSelect={props.onSelect && !props.disabled && !props.loading ? onSelect : undefined}
          onEndReached={
            props.onEndReached && !props.disabled && !props.loading ? onEndReached : undefined
          }
        />
      )}
      {!state.empty && state.loading && (
        <Text layout={placeholder.layout} {...placeholder.text}>
          {loadingLabel}
        </Text>
      )}
    </View>
  );
}

export const ActivityList = { Root };
