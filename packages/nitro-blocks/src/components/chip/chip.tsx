import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import {
  action,
  AgentScope,
  noArgs,
  useAgentControl,
  type AgentAction,
  type Confirmation,
} from "../../agent";
import {
  useStableCallback,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type Controller,
} from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import { impact, selectionChanged } from "../../native/actions/haptics";
import { Icon } from "../../native/icon";
import { Semantics } from "../../native/semantics";
import {
  createParts,
  usePartStyles,
  type PartProps,
  type PartStyleResolver,
  type StyleContext,
} from "../../parts";
import { useTheme } from "../../theme";
import {
  chipDefaults,
  chipMetrics,
  type ChipPart,
  type ChipStyles,
} from "./chip-styles";
import {
  createChipModel,
  normalizeRemoveConfirmation,
  type ChipActions,
  type ChipColor,
  type ChipModelOptions,
  type ChipSize,
  type ChipState,
  type ChipVariant,
  type RemoveConfirmation,
} from "./primitive";

export type { ChipColor, ChipSize, ChipVariant, RemoveConfirmation } from "./primitive";
export type { ChipPart } from "./chip-styles";
type ChipStyleContext = StyleContext<ChipVariant, ChipSize, ChipState>;

export type ChipProps = Pick<SharedViewProps, "layout"> & {
  label: string;
  /** Optional SF Symbol rendered in the leading slot. */
  icon?: string;
  variant?: ChipVariant;
  color?: ChipColor;
  size?: ChipSize;
  disabled?: boolean;
  selectable?: boolean;
  selected?: boolean;
  defaultSelected?: boolean;
  removable?: boolean;
  removeLabel?: string;
  /** Explicit remove content, beside the toggle when the chip is selectable. */
  removeSlot?: ReactNode;
  /** Localized agent confirmation required to expose the destructive `remove` agent action. */
  removeConfirm?: RemoveConfirmation;
  /** Alias for `removeConfirm` accepting a full `Confirmation` object. */
  confirm?: Confirmation;
  styles?: ChipStyles;
  api?: Controller<ChipActions>;
  agentId?: string;
  onToggle?(selected: boolean, details: ActionDetails): void;
  onRemove?(details: ActionDetails): void;
  children?: ReactNode;
};

type ChipInstance = {
  context: ChipStyleContext;
  style: PartStyleResolver<ChipPart>;
  label: string;
  icon?: string;
  removeLabel?: string;
  agentId?: string;
  confirmation?: Confirmation;
  remove(source?: ActionSource): ActionStatus;
};

const parts = createParts<ChipPart, ChipInstance>("Chip");

export function useChipPart(props: PartProps<ChipPart>, defaultPart: ChipPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  label,
  icon,
  variant = "primary",
  color = "default",
  size = "md",
  disabled = false,
  selectable,
  selected,
  defaultSelected,
  removable,
  removeLabel,
  removeSlot,
  removeConfirm,
  confirm,
  styles,
  layout,
  api,
  agentId,
  onToggle,
  onRemove,
  children,
}: ChipProps) {
  const { tokens } = useTheme();
  const isSelectable =
    selectable ?? (onToggle !== undefined || defaultSelected !== undefined || selected !== undefined);
  const hasExplicitRemove = removeSlot != null && typeof removeSlot !== "boolean";
  const isRemovable =
    removable ?? (onRemove !== undefined || removeLabel !== undefined || hasExplicitRemove);
  const hasDefaultRemove = removeSlot === undefined && children === undefined;
  const hasRemoveSlot = isRemovable && (hasExplicitRemove || hasDefaultRemove);
  const modelOptions: ChipModelOptions = {
    disabled,
    selectable: isSelectable,
    selected,
    defaultSelected,
    removable: isRemovable,
    removeLabel,
    onToggle,
    onRemove,
  };

  const committed = useRef(modelOptions);
  const [model] = useState(() => createChipModel(() => committed.current));

  // Commit options before `useSettleChange` reads the settled controlled value.
  useLayoutEffect(() => {
    committed.current = modelOptions;
  });
  const settle = useSettleChange();

  const localValue = useValueSnapshot(model.snapshot);
  const selectedState = isSelectable ? (selected ?? localValue) : Boolean(selected);
  const state: ChipState = {
    disabled,
    selected: selectedState,
    color,
    selectable: isSelectable,
    removable: isRemovable,
    hasRemoveSlot,
  };

  useLayoutEffect(() => api?.attach(model.actions), [api, model]);

  const rawConfirm = normalizeRemoveConfirmation(removeConfirm ?? confirm);
  const message = rawConfirm?.message;
  const approveLabel = rawConfirm?.approveLabel;
  const cancelLabel = rawConfirm?.cancelLabel;
  const confirmation = useMemo<Confirmation | undefined>(
    () =>
      message !== undefined && approveLabel !== undefined && cancelLabel !== undefined
        ? { message, approveLabel, cancelLabel }
        : undefined,
    [message, approveLabel, cancelLabel],
  );

  const toggleAction = useMemo(
    () =>
      action(noArgs, (_, source) => {
        const { status, next } = model.toggle(source);
        return settle(status, next, () => model.getSelected());
      }),
    [model, settle],
  );
  const removeAction = useMemo(
    () =>
      confirmation
        ? action(noArgs, (_, source) => model.remove(source), confirmation)
        : undefined,
    [model, confirmation],
  );

  const actions = useMemo<Record<string, AgentAction> | undefined>(() => {
    const map: Record<string, AgentAction> = {};
    if (isSelectable) map.toggle = toggleAction;
    if (isRemovable && removeAction) map.remove = removeAction;
    return Object.keys(map).length > 0 ? map : undefined;
  }, [isSelectable, isRemovable, toggleAction, removeAction]);

  const role = isSelectable ? "button" : isRemovable ? "group" : "text";
  const identity = agentId ?? label;
  useAgentControl(identity, {
    component: "Chip",
    role,
    name: label,
    get state() {
      return {
        disabled: committed.current.disabled ?? false,
        selected: model.getSelected(),
      };
    },
    actions,
  });

  const { context, style } = usePartStyles<ChipPart, ChipVariant, ChipSize, ChipState>(
    tokens,
    variant,
    size,
    state,
    chipDefaults,
    styles, "chip",
  );

  const onActivate = useStableCallback((fromTouch: boolean) => {
    const { status } = model.toggle("user");
    if (fromTouch && (status === "accepted" || status === "requested")) selectionChanged();
  });

  const instance = useMemo<ChipInstance>(
    () => ({
      context,
      style,
      label,
      icon,
      removeLabel,
      agentId: identity,
      confirmation,
      remove: model.remove,
    }),
    [context, style, label, icon, removeLabel, identity, confirmation, model],
  );
  const root = style("root");
  const splitTargets = isSelectable && hasRemoveSlot;
  const metrics = chipMetrics[size];
  const content = children === undefined ? (
    <>
      {icon ? <Leading /> : null}
      <Label />
    </>
  ) : children;
  const remove = hasRemoveSlot ? (hasDefaultRemove ? <Remove /> : removeSlot) : null;

  if (splitTargets) {
    return (
      <parts.Provider instance={instance}>
        <AgentScope id={identity}>
          <Semantics
            role="group"
            label={label}
            layout={{ ...root.layout, ...layout }}
            style={root.style}
          >
            <Semantics
              role="button"
              label={label}
              selected={selectedState}
              disabled={disabled}
              onActivateWithOrigin={onActivate}
              layout={{
                flexDirection: "row",
                alignItems: "center",
                minHeight: metrics.minHeight,
                minWidth: 44,
                paddingLeft: metrics.padding,
                paddingRight: tokens.spacing.xxs,
                gap: metrics.gap,
              }}
            >
              {content}
            </Semantics>
            {remove}
          </Semantics>
        </AgentScope>
      </parts.Provider>
    );
  }

  return (
    <parts.Provider instance={instance}>
      <AgentScope id={identity}>
        <Semantics
          role={role}
          label={label}
          selected={selectedState}
          disabled={disabled}
          onActivateWithOrigin={isSelectable ? onActivate : undefined}
          layout={{ ...root.layout, ...layout }}
          style={root.style}
        >
          {content}
          {remove}
        </Semantics>
      </AgentScope>
    </parts.Provider>
  );
}

const Label = memo(function Label({
  children,
  ...props
}: PartProps<ChipPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "label");
  const { text, ...view } = instance.style(part);
  return (
    <Text {...view} {...text}>
      {children ?? instance.label}
    </Text>
  );
});

const Leading = memo(function Leading({
  children,
  ...props
}: PartProps<ChipPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "leading");
  const { layout, style } = instance.style(part);
  const labelStyle = instance.style("label");
  const iconSize = chipMetrics[instance.context.size].icon;
  return (
    <View layout={layout} style={style}>
      {children ??
        (instance.icon ? (
          <Icon symbol={instance.icon} size={iconSize} color={labelStyle.text?.color} />
        ) : null)}
    </View>
  );
});

const Remove = memo(function Remove({
  children,
  ...props
}: PartProps<ChipPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "remove");
  const { layout, style, text } = instance.style(part);
  const name = children ?? instance.removeLabel ?? `Remove ${instance.label}`;
  const confirmation = instance.confirmation;
  const removable = instance.context.state.removable;

  // Same gate as the root: a chip that cannot be removed offers no agent `remove`.
  const removeActions = useMemo(
    () =>
      confirmation && removable
        ? { remove: action(noArgs, (_, source) => instance.remove(source), confirmation) }
        : undefined,
    [instance, confirmation, removable],
  );
  const onRemovePress = useStableCallback((fromTouch: boolean) => {
    const status = instance.remove("user");
    if (fromTouch && status === "accepted") impact("light");
  });

  useAgentControl(`${instance.agentId}:remove`, {
    component: "Chip",
    role: "button",
    name,
    state: {
      disabled: instance.context.state.disabled,
      selected: instance.context.state.selected,
    },
    actions: removeActions,
  });

  return (
    <Semantics
      role="button"
      label={name}
      disabled={instance.context.state.disabled}
      onActivateWithOrigin={onRemovePress}
      layout={layout}
      style={style}
    >
      <Text {...text}>{children ?? "×"}</Text>
    </Semantics>
  );
});

export const Chip = { Root, Leading, Label, Remove };
