import { memo, useCallback, useMemo, useRef, type ReactNode } from "react";
import { ScrollViewContent, Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback } from "../../core";
import { horizontalScrollContent } from "../../native/layout/horizontal-scroll";
import { HorizontalScrollView } from "../../native/layout/horizontal-scroll-view";
import { MaterialView } from "../../native/material";
import { Semantics } from "../../native/semantics";
import { usePartStyles, type PartProps } from "../../parts";
import { useTheme } from "../../theme";
import { Separator } from "../separator";
import { parts, TabContext, useTabsPart, type TabsInstance } from "./context";
import { TabIndicator, type TabView } from "./indicator";
import { Panel } from "./panel";
import type { TabItem, TabsSize, TabsState, TabsVariant } from "./primitive";
import { tabsStyles, type TabsPart, type TabsStyles } from "./styles";
import { useTabsControl, type TabsControl } from "./use-tabs";

export type TabsProps = TabsControl &
  Pick<SharedViewProps, "layout"> & {
    /** Defaults to `pill`. */
    variant?: TabsVariant;
    size?: TabsSize;
    /** Tabs keep their natural width and the list scrolls sideways. Defaults to false. */
    scrollable?: boolean;
    styles?: TabsStyles;
    children?: ReactNode;
  };

function Root({ variant = "pill", size = "md", scrollable = false, styles, layout, children, ...control }: TabsProps) {
  const { tokens } = useTheme();
  const { selected, controller, settleSelect } = useTabsControl(control);
  const disabled = control.disabled ?? false;
  const { style } = usePartStyles(
    tokens,
    variant,
    size,
    { disabled, value: selected, selected: false } satisfies TabsState,
    tabsStyles,
    styles, "tabs",
  );
  const tabs = useRef(new Map<string, TabView>()).current;
  const tabViewListeners = useRef(new Set<() => void>()).current;
  const instance = useMemo<TabsInstance>(
    () => ({
      tokens,
      style,
      styles,
      variant,
      size,
      scrollable,
      items: control.items,
      value: selected,
      disabled,
      select: controller.select,
      settleSelect,
      tabs,
      tabViewListeners,
    }),
    [tokens, style, styles, variant, size, scrollable, control.items, selected, disabled, controller, settleSelect, tabs, tabViewListeners],
  );
  const root = style("root");
  const merged = useMemo(() => ({ ...root.layout, ...layout }), [root.layout, layout]);
  return (
    <parts.Provider instance={instance}>
      <View layout={merged} style={root.style}>
        {children ?? <List />}
      </View>
    </parts.Provider>
  );
}

const rowLayout = { flexDirection: "row", alignItems: "stretch", flexGrow: 1 } as const;
// A scrolling strip keeps its natural width; the row-direction scroll view lets it overflow.
const scrollRowLayout = { ...horizontalScrollContent, alignItems: "stretch" } as const;

/** The tab strip: a track with the moving indicator under the tabs. */
function List({ children, ...props }: PartProps<TabsPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "list");
  const { layout, style } = instance.style(part);
  const height = layout?.height;
  const scrollLayout = useMemo(() => ({ height }), [height]);
  const tabs = children ?? instance.items.map((item) => <Tab key={item.key} tab={item} />);
  const row = (
    <>
      <TabIndicator instance={instance} />
      {tabs}
    </>
  );
  const content = instance.scrollable ? (
    <HorizontalScrollView layout={scrollLayout} showsIndicator={false}>
      <ScrollViewContent layout={scrollRowLayout}>{row}</ScrollViewContent>
    </HorizontalScrollView>
  ) : (
    <View layout={rowLayout}>{row}</View>
  );
  if (instance.variant === "glass") {
    return (
      <MaterialView layout={layout} style={style}>
        {content}
      </MaterialView>
    );
  }
  return (
    <View layout={layout} style={style}>
      {instance.variant === "underline" ? <Baseline /> : null}
      {content}
    </View>
  );
}

const baseline = { position: "absolute", left: 0, right: 0, bottom: 0 } as const;

/** The hairline under an underline tab strip. */
function Baseline() {
  return <Separator layout={baseline} />;
}

/** One tab. The default renders its label; pass children for icons or badges. */
const Tab = memo(function Tab({
  tab,
  children,
  ...props
}: PartProps<TabsPart> & { tab: TabItem; children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "tab");
  const selected = instance.value === tab.key;
  const disabled = instance.disabled || Boolean(tab.disabled);
  const { style } = usePartStyles(
    instance.tokens,
    instance.variant,
    instance.size,
    { disabled, value: instance.value, selected },
    tabsStyles,
    instance.styles, "tabs",
  );
  const { layout, style: tabStyle } = style(part);
  const fixedLayout = useMemo(
    () => (instance.scrollable ? layout : { ...layout, flexGrow: 1, flexBasis: 0 }),
    [instance.scrollable, layout],
  );
  const { tabs, tabViewListeners } = instance;
  const register = useCallback(
    (view: TabView | null) => {
      if (view === null) return;
      tabs.set(tab.key, view);
      for (const listener of tabViewListeners) listener();
      return () => {
        if (tabs.get(tab.key) !== view) return;
        tabs.delete(tab.key);
        for (const listener of tabViewListeners) listener();
      };
    },
    [tabs, tab.key, tabViewListeners],
  );
  const select = useMemo(
    () => action(noArgs, (_, source) => instance.settleSelect(tab.key, source)),
    [instance.settleSelect, tab.key],
  );
  useAgentControl(tab.key, {
    component: "Tabs",
    role: "tab",
    name: tab.label,
    state: { disabled, selected },
    actions: disabled ? undefined : { select },
  });
  const onActivate = useStableCallback(() => {
    instance.select(tab.key, "user");
  });
  return (
    <TabContext.Provider value={style}>
      <Semantics
        ref={register}
        role="tab"
        label={tab.label}
        selected={selected}
        disabled={disabled}
        onActivate={onActivate}
        layout={fixedLayout}
        style={tabStyle}
      >
        {children ?? <Label>{tab.label}</Label>}
      </Semantics>
    </TabContext.Provider>
  );
});

/** A tab's text, styled for its selected state. */
const Label = memo(function Label({ children, ...props }: PartProps<TabsPart> & { children: string }) {
  const { text, ...view } = useTabsPart(props, "label");
  return (
    <Text {...view} {...text}>
      {children}
    </Text>
  );
});

export const Tabs = { Root, List, Tab, Label, Panel };
