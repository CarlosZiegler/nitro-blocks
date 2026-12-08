import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { View, type SharedViewProps, type ViewRef } from "nitro-ui-renderer";
import { DragSourceHost, type DragPhase, type NativeDragSource } from "../../native/reorder/drag-source-host";
import { Semantics } from "../../native/semantics";
import { resolvePartStyle, type PartProps } from "../../parts";
import { parts, useDragFlags, useItemScope, type ReorderableInstance } from "./context";
import { reorderableListStyles, type ReorderableListPart } from "./styles";

function useItemStyle(instance: ReorderableInstance, part: ReorderableListPart, active: boolean, dragging: boolean) {
  const { tokens, styles, disabled, editing, jiggle, reducedMotion } = instance;
  const outlined = editing && (!jiggle || reducedMotion);
  return useMemo(
    () =>
      resolvePartStyle(
        part,
        { tokens, variant: "default", size: "md", state: { disabled, dragging, active, editing, outlined } },
        reorderableListStyles,
        styles, instance.family,
      ),
    [part, tokens, styles, disabled, dragging, active, editing, outlined],
  );
}

function useDragHandler(instance: ReorderableInstance, key: string, host: { current: NativeDragSource | null }) {
  const { surface } = instance;
  return useMemo(
    () => (phase: DragPhase, x: number, y: number) => surface.drag(key, host.current, phase, x, y),
    [surface, key, host],
  );
}

export type ReorderableItemProps = PartProps<ReorderableListPart> &
  Pick<SharedViewProps, "layout"> & {
    /** Runs when the item is tapped or activated with VoiceOver or TalkBack. */
    onPress?: () => void;
    /** Read after the name, e.g. what a tap opens. */
    hint?: string;
    children?: ReactNode;
  };

/**
 * One reorderable item, returned from `renderItem`. It reads its key and name from the record,
 * registers its frame for drop targeting, fades while it is dragged and carries the move actions
 * for VoiceOver and TalkBack. Rows start a drag after a rest when the root allows it.
 */
export function Item({ onPress, hint, layout, children, ...props }: ReorderableItemProps) {
  const { instance, part } = parts.usePart(props, "item");
  const { item, preview } = useItemScope("ReorderableList.Item");
  const { active, dragging } = useDragFlags(instance.model, item.key);
  const style = useItemStyle(instance, part, active && !preview, dragging);
  const container = useRef<ViewRef>(null);
  const host = useRef<NativeDragSource>(null);
  const onDrag = useDragHandler(instance, item.key, host);
  const { surface } = instance;

  useLayoutEffect(() => {
    const view = container.current;
    if (!view || preview) return;
    return surface.register(item.key, view);
  }, [surface, item.key, preview]);

  const merged = useMemo(() => ({ ...style.layout, ...layout }), [style.layout, layout]);
  if (preview) {
    return (
      <View layout={merged} style={style.style}>
        {children}
      </View>
    );
  }
  const movable = !instance.disabled && !item.disabled;
  return (
    <View ref={container} layout={merged} style={style.style}>
      <Semantics
        label={item.label}
        role={onPress ? "button" : undefined}
        hint={hint}
        disabled={item.disabled}
        actions={instance.accessibilityActions(item.key)}
        onActivate={onPress}
      >
        <DragSourceHost
          ref={host}
          pressDuration={movable ? instance.itemPressDuration : -1}
          jiggle={instance.editing && instance.jiggle && !instance.reducedMotion && !active}
          onDrag={onDrag}
        >
          {children}
        </DragSourceHost>
      </Semantics>
    </View>
  );
}

export type ReorderableHandleProps = PartProps<ReorderableListPart> & Pick<SharedViewProps, "layout">;

/**
 * The grip that starts a drag on touch down. VoiceOver and TalkBack skip it: the item's move
 * actions do the same job without a gesture.
 */
export function Handle({ layout, ...props }: ReorderableHandleProps) {
  const { instance, part } = parts.usePart(props, "handle");
  const { item, preview } = useItemScope("ReorderableList.Handle");
  const style = useItemStyle(instance, part, false, false);
  const host = useRef<NativeDragSource>(null);
  const onDrag = useDragHandler(instance, item.key, host);
  const merged = useMemo(() => ({ ...style.layout, ...layout }), [style.layout, layout]);
  const movable = !preview && !instance.disabled && !item.disabled;
  const { colors, opacity } = instance.tokens;
  const bar = (
    <View
      layout={{ width: 18, height: 2 }}
      style={{ background: colors.muted, cornerRadius: 1, opacity: movable || preview ? 1 : opacity.disabled }}
    />
  );
  return (
    <Semantics accessibilityHidden>
      <DragSourceHost ref={host} pressDuration={movable ? 0 : -1} onDrag={onDrag} layout={merged} style={style.style}>
        {bar}
        {bar}
        {bar}
      </DragSourceHost>
    </Semantics>
  );
}

export type DropIndicatorProps = PartProps<ReorderableListPart>;

/** The line (or the bar beside a grid tile) where the dragged item will land. Root draws it. */
export function DropIndicator(props: DropIndicatorProps) {
  const { instance, part } = parts.usePart(props, "dropIndicator");
  const style = useItemStyle(instance, part, false, true);
  return <View layout={style.layout} style={style.style} isUserInteractionEnabled={false} />;
}
