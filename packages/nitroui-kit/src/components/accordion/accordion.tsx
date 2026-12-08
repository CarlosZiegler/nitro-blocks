import { memo, useContext, useMemo, type ReactNode } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import { AgentScope } from "../../agent";
import { usePartStyles, type PartProps } from "../../parts";
import { useTheme } from "../../theme";
import { Separator } from "../separator";
import { sectionChildren } from "../section-children";
import { accordionParts, ItemContext, ItemIndexContext, type AccordionInstance } from "./context";
import { Content, Description, Indicator, Title, Trigger } from "./parts";
import type { AccordionSize, AccordionVariant } from "./primitive";
import { accordionInset, accordionStyles, type AccordionPart, type AccordionStyles } from "./styles";
import { useAccordionControl, type AccordionControl } from "./use-accordion";

export type AccordionProps = AccordionControl &
  Pick<SharedViewProps, "layout"> & {
    /** Defaults to `default`, a plain list with hairlines. */
    variant?: AccordionVariant;
    size?: AccordionSize;
    /** VoiceOver value of an open trigger. Pass a localized string. Defaults to "Expanded". */
    expandedLabel?: string;
    /** VoiceOver value of a closed trigger. Pass a localized string. Defaults to "Collapsed". */
    collapsedLabel?: string;
    styles?: AccordionStyles;
    children?: ReactNode;
  };

function Root({
  variant = "default",
  size = "md",
  expandedLabel = "Expanded",
  collapsedLabel = "Collapsed",
  styles,
  layout,
  children,
  ...control
}: AccordionProps) {
  const { tokens } = useTheme();
  const { expanded, controller, settled, entries } = useAccordionControl(control);
  const disabled = control.disabled ?? false;
  const { style } = usePartStyles(
    tokens,
    variant,
    size,
    { expanded: false, disabled, first: true },
    accordionStyles,
    styles, "accordion",
  );
  const instance = useMemo<AccordionInstance>(
    () => ({
      tokens,
      style,
      styles,
      variant,
      size,
      expanded,
      disabled,
      expandedLabel,
      collapsedLabel,
      toggle: controller.toggle,
      expand: controller.expand,
      collapse: controller.collapse,
      agent: settled,
      entries,
    }),
    [tokens, style, styles, variant, size, expanded, disabled, expandedLabel, collapsedLabel, controller, settled, entries],
  );
  const root = style("root");
  const merged = useMemo(() => ({ ...root.layout, ...layout }), [root.layout, layout]);
  return (
    <accordionParts.Provider instance={instance}>
      <View layout={merged} style={root.style}>
        {sectionChildren(children).map(({ child, key }, index) => (
          <ItemIndexContext.Provider key={key} value={index}>{child}</ItemIndexContext.Provider>
        ))}
      </View>
    </accordionParts.Provider>
  );
}

export type AccordionItemProps = PartProps<AccordionPart> &
  Pick<SharedViewProps, "layout"> & {
    /** Stable key used in `value`, by the controller and by the agent. */
    itemKey: string;
    disabled?: boolean;
    children?: ReactNode;
  };

/** One section: a trigger and its content. Items after the first draw a hairline above them. */
const Item = memo(function Item({ itemKey, disabled: itemDisabled = false, part, layout, children }: AccordionItemProps) {
  const { instance, part: resolved } = accordionParts.usePart({ part }, "item");
  const index = useContext(ItemIndexContext);
  const expanded = instance.expanded.includes(itemKey);
  const disabled = instance.disabled || itemDisabled;
  const { style } = usePartStyles(
    instance.tokens,
    instance.variant,
    instance.size,
    { expanded, disabled, first: index === 0 },
    accordionStyles,
    instance.styles, "accordion",
  );
  const item = useMemo(() => ({ key: itemKey, expanded, disabled, style }), [itemKey, expanded, disabled, style]);
  const own = style(resolved);
  const merged = useMemo(() => ({ ...own.layout, ...layout }), [own.layout, layout]);
  const divider = index > 0 && instance.variant !== "splitted";
  return (
    <ItemContext.Provider value={item}>
      <View layout={merged} style={own.style}>
        {divider ? <Separator inset={{ start: accordionInset(instance.tokens, instance.variant) }} /> : null}
        <AgentScope id={itemKey}>{children}</AgentScope>
      </View>
    </ItemContext.Provider>
  );
});

export const Accordion = { Root, Item, Trigger, Title, Description, Indicator, Content };
