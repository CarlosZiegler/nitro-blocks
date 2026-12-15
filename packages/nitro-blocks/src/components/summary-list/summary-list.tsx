import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  GestureRecognizerState,
  LongPressGestureRecognizer,
  processColor,
  ScrollView,
  ScrollViewContent,
  Text,
  View,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { action, AgentPresentation, AgentScope, useAgentControl } from "../../agent";
import {
  useSettleChange,
  useStableCallback,
  type ActionDetails,
  type ActionSource,
  type Controller,
  type ValueOptions,
} from "../../core";
import { createValueStore, useValueSnapshot } from "../../core/value-store";
import { FintechClipboard } from "../../native/fintech/FintechClipboard.nitro";
import { MoneyDisplayHost } from "../../native/fintech/hosts";
import { CollapsibleHost } from "../../native/layout/collapsible-host";
import { announce, Semantics } from "../../native/semantics";
import { fintechLanguage, isFintechRtl } from "../../native/fintech/locale";
import { usePartStyles, type PartStyleResolver, type PartStyles } from "../../parts";
import { motionDuration, textStyle, useTheme } from "../../theme";
import { formatMoney } from "../amount-field/money";
import { Button } from "../button";
import { DialogHost } from "../dialog/native-dialog";
import type { NativeSemanticsView } from "../../native/semantics/NativeSemanticsView.nitro";
import { Separator } from "../separator";
import { summaryListLabels } from "./labels";
import {
  toggleSummaryGroup,
  type summaryListPrimitive,
  type SummaryGroup,
  type SummaryListActions,
  type SummaryListItem,
  type SummaryListState,
  type SummaryRow,
} from "./primitive";

export type SummaryListPart = (typeof summaryListPrimitive.parts)[number];
export type SummaryListStyles = PartStyles<SummaryListPart, "default", "md", SummaryListState>;
export interface SummaryListCopyDetails {
  readonly rowId: string;
  readonly source: "user";
  readonly reason: "long-press" | "accessibility";
}

export interface SummaryListProps
  extends
    Omit<ValueOptions<readonly string[]>, "onValueCommit" | "onValueChange">,
    Pick<SharedViewProps, "layout"> {
  label: string;
  /** Receipt rows and groups. Group IDs identify the entries in `value`. */
  items: readonly SummaryListItem[];
  locale?: string;
  copyLabel?: string;
  copiedLabel?: string;
  /** Fires after a copy, with the row ID and interaction method. */
  onCopy?(details: SummaryListCopyDetails): void;
  expandedLabel?: string;
  collapsedLabel?: string;
  onValueChange?(
    expanded: readonly string[],
    details: ActionDetails & { reason: "toggle-group" },
  ): void;
  api?: Controller<SummaryListActions>;
  agentId?: string;
  styles?: SummaryListStyles;
}

const defaults: SummaryListStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.xs } }),
  row: ({ tokens }) => ({
    layout: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
      paddingHorizontal: tokens.spacing.sm,
    },
  }),
  group: ({ tokens }) => ({ layout: { paddingHorizontal: tokens.spacing.sm } }),
  label: ({ tokens }) => ({
    layout: { flex: 1 },
    text: textStyle(tokens, "callout", tokens.colors.foreground),
  }),
  value: ({ tokens }) => ({ text: textStyle(tokens, "callout", tokens.colors.foreground) }),
  total: ({ tokens }) => ({
    text: { ...textStyle(tokens, "headline", tokens.colors.foreground), fontWeight: "bold" },
  }),
  discount: ({ tokens }) => ({ text: textStyle(tokens, "callout", tokens.colors.success) }),
  info: ({ tokens }) => ({ text: textStyle(tokens, "callout", tokens.colors.link) }),
};

let clipboard: FintechClipboard | undefined;
const noChoices: [] = [];
const ignoreChoice = () => {};

type RowContext = {
  locale: string;
  rtl: boolean;
  disabled: boolean;
  copyLabel: string;
  copiedLabel: string;
  onCopy?: SummaryListProps["onCopy"];
  style: PartStyleResolver<SummaryListPart>;
};

function Row({ row, context }: { row: SummaryRow; context: RowContext }) {
  const theme = useTheme();
  const { tokens } = theme;
  const { style, locale, disabled } = context;
  const [open, setOpen] = useState(false);
  const anchor = useRef<NativeSemanticsView>(null);
  const value = typeof row.value === "string" ? row.value : formatMoney(row.value, locale);
  const canCopy = row.copyable && !disabled;
  const info = disabled ? undefined : row.info;
  const copy = useStableCallback((reason: SummaryListCopyDetails["reason"]) => {
    if (!canCopy || !(clipboard ??= new FintechClipboard()).copy(row.label, value)) return;
    announce(context.copiedLabel);
    context.onCopy?.({ rowId: row.id, source: "user", reason });
  });
  const showInfo = useStableCallback(() => setOpen(true));
  const dismissInfo = useStableCallback(() => setOpen(false));
  const gestures = useMemo(() => (canCopy ? [new LongPressGestureRecognizer()] : []), [canCopy]);
  useLayoutEffect(() => {
    const gesture = gestures[0];
    if (!gesture) return;
    gesture.onLongPress = (recognizer) => {
      if (recognizer.state === GestureRecognizerState.Began) copy("long-press");
    };
    return () => {
      gesture.onLongPress = undefined;
      gesture.dispose();
    };
  }, [copy, gestures]);
  const actions = [
    ...(canCopy ? [{ name: context.copyLabel, perform: () => copy("accessibility") }] : []),
    ...(info ? [{ name: info.label, perform: showInfo }] : []),
  ];
  const total = row.kind === "total";
  const valueStyle = style(total ? "total" : row.kind === "discount" ? "discount" : "value");
  const labelStyle = style("label");
  const rowStyle = style("row");
  return (
    <View>
      {total && <Separator />}
      <Semantics
        ref={anchor}
        role={info ? "button" : "text"}
        label={row.label}
        value={value}
        actions={actions}
        onActivate={info ? showInfo : undefined}
        layout={
          context.rtl ? { ...rowStyle.layout, flexDirection: "row-reverse" } : rowStyle.layout
        }
        style={rowStyle.style}
        gestureRecognizers={canCopy ? gestures : undefined}
      >
        <Semantics accessibilityHidden layout={{ ...labelStyle.layout, flex: 1 }}>
          <Text {...labelStyle.text} {...(total ? style("total").text : undefined)}>
            {row.label}
          </Text>
        </Semantics>
        <Semantics accessibilityHidden layout={{ maxWidth: "55%", flexShrink: 1 }}>
          {typeof row.value === "string" ? (
            <Text {...valueStyle.text}>{value}</Text>
          ) : (
            <MoneyDisplayHost
              compact
              reducedMotion
              duration={0}
              content={{
                text: value,
                label: row.label,
                fractionStart: 0,
                fractionEnd: 0,
                danger: false,
                color: valueStyle.text?.color ?? tokens.colors.foreground,
              }}
            />
          )}
        </Semantics>
        {row.info && (
          <Semantics
            accessibilityHidden
            layout={{ alignItems: "center", justifyContent: "center" }}
          >
            <Text {...style("info").text}>ⓘ</Text>
          </Semantics>
        )}
      </Semantics>
      {info && (
        <AgentPresentation active={open}>
          <DialogHost
            open={open}
            custom
            presentationMode="popover"
            arrow="any"
            returnFocus={anchor.current ?? undefined}
            glass={theme.material === "glass"}
            overlayColor={processColor(tokens.colors.overlay)}
            dark={theme.scheme === "dark"}
            animatePresentation={!theme.reducedMotion}
            title={info.title}
            message={info.message}
            cancelLabel={info.closeLabel}
            choices={noChoices}
            onChoice={ignoreChoice}
            onCancel={dismissInfo}
            layout={{ position: "absolute", width: 260, height: 190 }}
          >
            <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
              <ScrollViewContent layout={{ padding: tokens.spacing.lg, gap: tokens.spacing.sm }}>
                <Text {...textStyle(tokens, "headline", tokens.colors.overlayForeground)}>
                  {info.title}
                </Text>
                <Text {...textStyle(tokens, "callout", tokens.colors.overlayForeground)}>
                  {info.message}
                </Text>
                <Button.Root label={info.closeLabel} variant="ghost" onPress={dismissInfo} />
              </ScrollViewContent>
            </ScrollView>
          </DialogHost>
        </AgentPresentation>
      )}
    </View>
  );
}

function GroupBody({
  item,
  expanded,
  context,
}: {
  item: SummaryGroup;
  expanded: boolean;
  context: RowContext;
}) {
  const theme = useTheme();
  const [hasOpened, setHasOpened] = useState(expanded);
  useLayoutEffect(() => {
    if (expanded) setHasOpened(true);
  }, [expanded]);
  const style = context.style("group");
  return (
    <CollapsibleHost
      expanded={expanded}
      duration={motionDuration(theme, "disclosure")}
      layout={expanded ? {} : { height: 0 }}
    >
      {(expanded || hasOpened) && (
        <AgentScope id={item.id} discoverable={expanded}>
          <Semantics
            accessibilityHidden={!expanded}
            layout={{ flexShrink: 0, ...style.layout }}
            style={style.style}
          >
            {item.rows.map((row) => (
              <Row
                key={row.id}
                row={row}
                context={expanded ? context : { ...context, disabled: true }}
              />
            ))}
          </Semantics>
        </AgentScope>
      )}
    </CollapsibleHost>
  );
}

function isGroup(item: SummaryListItem): item is SummaryGroup {
  return "rows" in item;
}

const empty: readonly string[] = [];

function Root({ locale = "en", ...props }: SummaryListProps) {
  const { tokens } = useTheme();
  const options = useRef(props);
  useLayoutEffect(() => {
    options.current = props;
  });
  const store = useMemo(
    () =>
      createValueStore(
        () => ({
          ...options.current,
          onValueChange: (value, details) =>
            options.current.onValueChange?.(
              value,
              Object.assign(details, { reason: "toggle-group" as const }),
            ),
        }),
        empty,
      ),
    [],
  );
  const local = useValueSnapshot(store.snapshot);
  const expanded = props.value ?? local;
  const settle = useSettleChange();
  const hasGroup = useStableCallback((id: string) =>
    props.items.some((item) => item.id === id && isGroup(item)),
  );
  const toggle = useStableCallback((id: string, source: ActionSource = "api") =>
    hasGroup(id) ? store.change(toggleSummaryGroup(store.get(), id), source) : "unavailable",
  );
  const actions = useMemo(() => ({ toggle }), [toggle]);
  useLayoutEffect(() => props.api?.attach(actions), [props.api, actions]);
  const agentActions = useMemo(
    () => ({
      toggle: action(
        (id): id is string => typeof id === "string" && hasGroup(id),
        async (id, source) => {
          const expected = !store.get().includes(id);
          return settle(toggle(id, source), expected, () => store.get().includes(id));
        },
      ),
    }),
    [hasGroup, settle, store, toggle],
  );
  useAgentControl(props.agentId, {
    component: "SummaryList",
    role: "list",
    name: props.label,
    state: { disabled: props.disabled },
    options: props.items.filter(isGroup).map(({ id, label }) => ({ key: id, name: label })),
    actions: agentActions,
  });

  const state = useMemo(
    () => ({ expanded, disabled: !!props.disabled }),
    [expanded, props.disabled],
  );
  const localized = summaryListLabels[fintechLanguage(locale)];
  const { style } = usePartStyles(tokens, "default", "md", state, defaults, props.styles);
  const root = style("root");
  const rowStyle = style("row");
  const context = {
    locale,
    style,
    rtl: isFintechRtl(locale),
    disabled: !!props.disabled,
    copyLabel: props.copyLabel ?? localized.copy,
    copiedLabel: props.copiedLabel ?? localized.copied,
    onCopy: props.onCopy,
  };
  return (
    <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
      {props.items.map((item) => {
        if (!isGroup(item)) return <Row key={item.id} row={item} context={context} />;
        const open = expanded.includes(item.id);
        return (
          <View key={item.id}>
            <Semantics
              role="button"
              label={item.label}
              disabled={props.disabled}
              value={
                open
                  ? (props.expandedLabel ?? localized.expanded)
                  : (props.collapsedLabel ?? localized.collapsed)
              }
              layout={{
                ...rowStyle.layout,
                ...(context.rtl ? { flexDirection: "row-reverse" } : {}),
                justifyContent: "space-between",
              }}
              onActivate={() => {
                toggle(item.id, "user");
              }}
            >
              <Text {...style("label").text}>{item.label}</Text>
              <Text {...style("value").text}>{open ? "−" : "+"}</Text>
            </Semantics>
            <GroupBody item={item} expanded={open} context={context} />
          </View>
        );
      })}
    </View>
  );
}
export const SummaryList = { Root };
