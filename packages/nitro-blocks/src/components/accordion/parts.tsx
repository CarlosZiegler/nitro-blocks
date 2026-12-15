import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimationCurve, Text, View, type Animator, type SharedViewProps, type ViewRef } from "nitro-ui-renderer";
import { AgentScope } from "../../agent";
import { Icon } from "../../native/icon";
import { CollapsibleHost } from "../../native/layout/collapsible-host";
import { Semantics } from "../../native/semantics";
import type { PartProps } from "../../parts";
import { motionDuration, useTheme } from "../../theme";
import { accordionParts } from "./context";
import type { AccordionPart } from "./styles";
import { useAccordionItem, useAccordionTrigger } from "./use-accordion-item";

/** Resolve a part's style inside an `Accordion.Item`, for custom children that opt in with `part`. */
export function useAccordionPart(props: PartProps<AccordionPart>, defaultPart: AccordionPart) {
  const { part = defaultPart } = props;
  return useAccordionItem().style(part);
}

export type AccordionTriggerProps = PartProps<AccordionPart> & {
  /** A second line under the title. */
  description?: string;
  hint?: string;
} & (
    | { children: string; label?: string }
    /** Custom content needs a spoken name. Add `Accordion.Indicator` for the chevron. */
    | { children: ReactNode; label: string }
  );

/** The row that expands and collapses its item. VoiceOver reads it as a button with its state. */
export const Trigger = memo(function Trigger({ children, label, description, hint, part }: AccordionTriggerProps) {
  const { instance } = accordionParts.usePart({ part }, "trigger");
  const item = useAccordionItem();
  const title = typeof children === "string" ? children : undefined;
  const name = label ?? title ?? "";
  const onActivate = useAccordionTrigger(instance, item, name);
  const { layout, style } = item.style(part ?? "trigger");
  return (
    <Semantics
      role="button"
      label={description === undefined ? name : `${name}, ${description}`}
      value={item.expanded ? instance.expandedLabel : instance.collapsedLabel}
      hint={hint}
      disabled={item.disabled}
      onActivate={onActivate}
      // A tint behind the row: dimming the title on every tap reads as the text flickering.
      pressLook="highlight"
      layout={layout}
      style={style}
    >
      {title === undefined ? (
        children
      ) : (
        <>
          <Heading title={title} description={description} />
          <Indicator />
        </>
      )}
    </Semantics>
  );
});

function Heading({ title, description }: { title: string; description?: string }) {
  const heading = useAccordionPart({}, "heading");
  return (
    <View layout={heading.layout} style={heading.style}>
      <Title>{title}</Title>
      {description === undefined ? null : <Description>{description}</Description>}
    </View>
  );
}

export const Title = memo(function Title({ children, ...props }: PartProps<AccordionPart> & { children: string }) {
  const { text, layout, style } = useAccordionPart(props, "title");
  return (
    <Text layout={layout} style={style} {...text}>
      {children}
    </Text>
  );
});

export const Description = memo(function Description({
  children,
  ...props
}: PartProps<AccordionPart> & { children: string }) {
  const { text, layout, style } = useAccordionPart(props, "description");
  return (
    <Text layout={layout} style={style} {...text}>
      {children}
    </Text>
  );
});

/**
 * The chevron. It turns to point down while open, natively. A second toggle reverses it from where
 * it is, and reduced motion, turned on even mid-turn, puts it at its final angle.
 */
export const Indicator = memo(function Indicator(props: PartProps<AccordionPart>) {
  const { expanded } = useAccordionItem();
  const theme = useTheme();
  const { layout, style, text } = useAccordionPart(props, "indicator");
  const ref = useRef<ViewRef>(null);
  const shown = useRef<boolean | undefined>(undefined);
  const running = useRef<Animator | undefined>(undefined);
  const duration = motionDuration(theme, "disclosure");
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view) return;
    const angle = expanded ? 90 : 0;
    if (shown.current === expanded && (duration > 0 || !running.current)) return;
    running.current?.stopAnimation(true);
    running.current = undefined;
    if (shown.current === undefined || duration === 0) {
      view.setRotation(angle);
    } else {
      const animator = view.animate(duration, AnimationCurve.EaseInOut, () => view.setRotation(angle));
      running.current = animator;
      animator.startAnimation();
    }
    shown.current = expanded;
  }, [expanded, duration]);
  useLayoutEffect(() => () => {
    running.current?.stopAnimation(true);
    running.current = undefined;
  }, []);
  return (
    <View ref={ref} layout={layout} style={style} isUserInteractionEnabled={false}>
      <Icon symbol="chevron.right" size={text?.fontSize} color={text?.color} />
    </View>
  );
});

const closed = { height: 0 } as const;
const open = {} as const;

/**
 * The item's body. It mounts on first expand and then stays mounted, so its state survives
 * collapsing; while collapsed it leaves the accessibility tree and the agent snapshot. The
 * height change animates natively, together with the items below it.
 */
export function Content({
  children,
  layout,
  ...props
}: PartProps<AccordionPart> & Pick<SharedViewProps, "layout"> & { children?: ReactNode }) {
  const item = useAccordionItem();
  const theme = useTheme();
  const [hasOpened, setHasOpened] = useState(item.expanded);
  useLayoutEffect(() => {
    if (item.expanded) setHasOpened(true);
  }, [item.expanded]);
  const content = useAccordionPart(props, "content");
  // The body keeps its own height while the clipping region is shorter.
  const inner = useMemo(() => ({ flexShrink: 0, ...content.layout, ...layout }), [content.layout, layout]);
  return (
    <CollapsibleHost
      expanded={item.expanded}
      duration={motionDuration(theme, "disclosure")}
      layout={item.expanded ? open : closed}
    >
      {item.expanded || hasOpened ? (
        <AgentScope id={`content:${item.key}`} discoverable={item.expanded}>
          <Semantics role="group" accessibilityHidden={!item.expanded} layout={inner} style={content.style}>
            {children}
          </Semantics>
        </AgentScope>
      ) : null}
    </CollapsibleHost>
  );
}
