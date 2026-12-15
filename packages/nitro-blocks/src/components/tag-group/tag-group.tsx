import {
  isValidElement,
  memo,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import {
  action,
  AgentScope,
  useAgentControl,
  type AgentAction,
  type Confirmation,
} from "../../agent";
import {
  useStableCallback,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
  type Controller,
} from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { selectionChildren } from "../../native/selection/children";
import { Semantics } from "../../native/semantics";
import {
  createParts,
  usePartStyles,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme } from "../../theme";
import { Chip, type ChipProps } from "../chip";
import {
  createTagGroupStore,
  mergeTagChipStyles,
  normalizeTagKeys,
  resolveTagRemoveConfirmation,
  sameTagItems,
  sameTagKeys,
  tagGroupPrimitive,
  type TagGroupActions,
  type TagGroupColor,
  type TagGroupItem,
  type TagGroupOptions,
  type TagGroupRemoveConfirm,
  type TagGroupSelectionMode,
  type TagGroupSize,
  type TagGroupState,
  type TagGroupVariant,
} from "./primitive";

export type {
  TagGroupColor,
  TagGroupItem,
  TagGroupRemoveConfirm,
  TagGroupSelectionMode,
  TagGroupSize,
  TagGroupVariant,
} from "./primitive";
export type TagGroupPart = (typeof tagGroupPrimitive.parts)[number];
type TagGroupStyles = PartStyles<TagGroupPart, TagGroupVariant, TagGroupSize, TagGroupState>;
type TagGroupContext = StyleContext<TagGroupVariant, TagGroupSize, TagGroupState>;

export type TagGroupProps = Pick<SharedViewProps, "layout"> &
  Omit<TagGroupOptions, "items"> & {
    label: string;
    hint?: string;
    items?: readonly TagGroupItem[];
    /** Localized agent confirmation required to expose destructive `remove` agent actions. */
    removeConfirm?: TagGroupRemoveConfirm;
    variant?: TagGroupVariant;
    color?: TagGroupColor;
    size?: TagGroupSize;
    styles?: TagGroupStyles;
    api?: Controller<TagGroupActions>;
    agentId?: string;
    children?: ReactNode;
  };

export type TagGroupTagProps = TagGroupItem &
  PartProps<TagGroupPart> & {
    variant?: TagGroupVariant;
    color?: TagGroupColor;
    styles?: ChipProps["styles"];
    removeSlot?: ChipProps["removeSlot"];
    children?: ReactNode;
  };

type Instance = {
  context: TagGroupContext;
  style: PartStyleResolver<TagGroupPart>;
  label: string;
  hint?: string;
  items: readonly TagGroupItem[];
  disabledKeys: readonly string[];
  removable: boolean;
  confirmMap: ReadonlyMap<string, Confirmation>;
  toggle(key: string, source: ActionSource): ChangeStatus;
  remove(key: string, source: ActionSource): ActionStatus;
};

const EMPTY_KEYS: readonly string[] = [];
const EMPTY_ITEMS: readonly TagGroupItem[] = [];
const EMPTY_CONFIRM_MAP: ReadonlyMap<string, Confirmation> = new Map();

const parts = createParts<TagGroupPart, Instance>("TagGroup");

const defaults: TagGroupStyles = {
  root: ({ tokens }) => ({
    layout: { gap: tokens.spacing.xs },
  }),
  label: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: { ...textStyle(tokens, "callout", tokens.colors.foreground), fontWeight: "semibold" },
  }),
  hint: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
  list: ({ tokens }) => ({
    layout: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: tokens.spacing.sm,
    },
  }),
  tag: () => ({}),
};

export function useTagGroupPart(props: PartProps<TagGroupPart>, defaultPart: TagGroupPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function useStableKeys(keys: readonly string[]): readonly string[] {
  const ref = useRef(keys);
  if (!sameTagKeys(ref.current, keys)) ref.current = keys;
  return ref.current;
}

function collectTagItems(children: ReactNode): TagGroupItem[] {
  const result: TagGroupItem[] = [];
  for (const child of selectionChildren(children)) {
    if (!isValidElement(child)) continue;
    if (child.type === Tag) {
      const tagProps = child.props as TagGroupTagProps;
      result.push({
        value: tagProps.value,
        label: tagProps.label,
        icon: tagProps.icon,
        disabled: tagProps.disabled,
        removeLabel: tagProps.removeLabel,
      });
    } else if (child.type === List) {
      const listProps = child.props as { children?: ReactNode };
      result.push(...collectTagItems(listProps.children));
    }
  }
  return result;
}

type Pending = {
  expected: readonly string[];
  resolve(status: ActionStatus): void;
};

function Root(props: TagGroupProps) {
  const { tokens } = useTheme();
  const childNodes = useMemo(() => selectionChildren(props.children), [props.children]);
  const directTags = useMemo(
    () => childNodes.filter((child) => isValidElement(child) && child.type === Tag),
    [childNodes],
  );
  const collectedItems = useMemo(
    () => (props.items ? undefined : collectTagItems(props.children)),
    [props.items, props.children],
  );
  const rawItems = props.items ?? collectedItems ?? EMPTY_ITEMS;
  const itemsRef = useRef(rawItems);
  if (!sameTagItems(itemsRef.current, rawItems)) itemsRef.current = rawItems;
  const items = itemsRef.current;

  const selectionMode = props.selectionMode ?? "none";
  const disabledKeys = useStableKeys(props.disabledKeys ?? EMPTY_KEYS);
  const options: TagGroupOptions = {
    selectionMode,
    value: props.value,
    defaultValue: props.defaultValue,
    disabled: props.disabled,
    disabledKeys,
    items,
    onValueChange: props.onValueChange,
    onRemove: props.onRemove,
  };

  const committed = useRef(options);
  const pending = useRef<Pending[]>([]);
  const [, reconcile] = useReducer((revision: number) => revision + 1, 0);
  const [model] = useState(() => createTagGroupStore(() => committed.current));

  useLayoutEffect(() => {
    committed.current = options;
    const current = model.get();
    for (const request of pending.current.splice(0)) {
      request.resolve(sameTagKeys(current, request.expected) ? "accepted" : "refused");
    }
  });

  useLayoutEffect(
    () => () => {
      for (const request of pending.current.splice(0)) request.resolve("refused");
    },
    [],
  );

  useLayoutEffect(() => props.api?.attach(model.actions), [props.api, model]);

  const settle = useStableCallback(
    (status: ChangeStatus, expected: readonly string[]): ActionStatus | Promise<ActionStatus> => {
      if (status !== "requested") return status;
      return new Promise((resolve) => {
        pending.current.push({ expected, resolve });
        reconcile();
      });
    },
  );

  const variant = props.variant ?? "secondary";
  const color = props.color ?? "default";
  const size = props.size ?? "md";
  const disabled = props.disabled ?? false;
  const localValue = useValueSnapshot(model.snapshot);
  const value = useStableKeys(normalizeTagKeys(props.value ?? localValue, selectionMode, items));
  const state: TagGroupState = { disabled, selectionMode, value, color };

  const removable = Boolean(props.onRemove);
  const confirmEntries = useMemo(() => {
    if (!removable || !props.removeConfirm) return undefined;
    const entries: [string, Confirmation][] = [];
    for (const item of items) {
      const conf = resolveTagRemoveConfirmation(props.removeConfirm, item);
      if (conf) entries.push([item.value, conf]);
    }
    return entries.length > 0 ? entries : undefined;
  }, [removable, props.removeConfirm, items]);

  const confirmRevision = JSON.stringify(
    confirmEntries?.map(([key, conf]) => [key, conf.message, conf.approveLabel, conf.cancelLabel]) ??
      [],
  );
  const confirmMapRef = useRef<{ revision: string; map: ReadonlyMap<string, Confirmation> }>({
    revision: "[]",
    map: EMPTY_CONFIRM_MAP,
  });
  if (confirmMapRef.current.revision !== confirmRevision) {
    confirmMapRef.current = {
      revision: confirmRevision,
      map: confirmEntries ? new Map(confirmEntries) : EMPTY_CONFIRM_MAP,
    };
  }
  const confirmMap = confirmMapRef.current.map;

  const agentActions = useMemo(() => {
    const isString = (input: unknown): input is string => typeof input === "string";
    const actions: Record<string, AgentAction> = {};
    if (selectionMode !== "none") {
      actions.select = action(isString, (key, source) => {
        const { status, next } = model.select(key, source);
        return settle(status, next);
      });
      actions.toggle = action(isString, (key, source) => {
        const { status, next } = model.toggle(key, source);
        return settle(status, next);
      });
    }
    if (removable && confirmMap.size > 0) {
      actions.remove = action(
        isString,
        (key, source) => {
          if (!confirmMap.has(key)) return "unavailable";
          return model.remove(key, source);
        },
        (key) => {
          const current = committed.current;
          const item = current.items.find((entry) => entry.value === key);
          if (!item || current.disabled || item.disabled || current.disabledKeys?.includes(key)) {
            return undefined;
          }
          return confirmMap.get(key);
        },
      );
    }
    return Object.keys(actions).length > 0 ? actions : undefined;
  }, [model, settle, selectionMode, removable, confirmMap]);

  const identity = props.agentId ?? props.label;
  const agentOptions = useMemo(
    () =>
      items
        .filter((item) => !disabled && !item.disabled && !disabledKeys.includes(item.value))
        .map((item) => ({ key: item.value, name: item.label })),
    [items, disabled, disabledKeys],
  );
  useAgentControl(props.agentId, {
    component: "TagGroup",
    role: "group",
    name: props.label,
    value: value.join(","),
    state: { disabled },
    options: agentOptions,
    actions: agentActions,
  });

  const { context, style } = usePartStyles<
    TagGroupPart,
    TagGroupVariant,
    TagGroupSize,
    TagGroupState
  >(tokens, variant, size, state, defaults, props.styles, "tagGroup");

  const toggle = useStableCallback((key: string, source: ActionSource) =>
    model.actions.toggle(key, source),
  );
  const remove = useStableCallback((key: string, source: ActionSource) =>
    model.actions.remove(key, source),
  );

  const instance = useMemo<Instance>(
    () => ({
      context,
      style,
      label: props.label,
      hint: props.hint,
      items,
      disabledKeys,
      removable,
      confirmMap,
      toggle,
      remove,
    }),
    [
      context,
      style,
      props.label,
      props.hint,
      items,
      disabledKeys,
      removable,
      confirmMap,
      toggle,
      remove,
    ],
  );
  const root = style("root");

  const hasExplicitList = childNodes.some((child) => isValidElement(child) && child.type === List);
  const nonTagChildren = childNodes.filter((child) => !directTags.includes(child));

  return (
    <parts.Provider instance={instance}>
      <AgentScope id={identity}>
        <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
          {hasExplicitList ? (
            props.children
          ) : directTags.length > 0 ? (
            <>
              {nonTagChildren.length > 0 ? nonTagChildren : <Label />}
              <List>{directTags}</List>
              {nonTagChildren.length === 0 ? <Hint /> : null}
            </>
          ) : (
            <>
              <Label />
              <List />
              <Hint />
            </>
          )}
        </View>
      </AgentScope>
    </parts.Provider>
  );
}

const List = memo(function List({
  children,
  ...props
}: PartProps<TagGroupPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "list");
  const { layout, style } = instance.style(part);
  return (
    <Semantics role="group" label={instance.label} layout={layout} style={style}>
      {children ??
        instance.items.map((item) => (
          <Tag
            key={item.value}
            value={item.value}
            label={item.label}
            icon={item.icon}
            disabled={item.disabled}
            removeLabel={item.removeLabel}
          />
        ))}
    </Semantics>
  );
});

const Tag = memo(function Tag({
  value,
  label,
  icon,
  disabled = false,
  removeLabel,
  removeSlot,
  variant,
  color,
  styles,
  children,
  ...partProps
}: TagGroupTagProps) {
  const { instance, part } = parts.usePart(partProps, "tag");
  const { variant: groupVariant, size, state } = instance.context;
  const tagSlot = instance.style(part);
  const isSelectable = state.selectionMode !== "none";
  const isSelected = isSelectable && state.value.includes(value);
  const isDisabled = state.disabled || disabled || instance.disabledKeys.includes(value);
  const tagConfirm = instance.confirmMap.get(value);

  const chipStyles = useMemo(() => mergeTagChipStyles(tagSlot, styles), [tagSlot, styles]);

  const handleToggle = useStableCallback((_next: boolean, details: ActionDetails) => {
    const status = instance.toggle(value, details.source);
    if (status === "refused" || status === "disabled" || status === "unavailable") {
      details.preventDefault();
    }
  });

  const handleRemove = useStableCallback((details: ActionDetails) => {
    const status = instance.remove(value, details.source);
    if (status === "refused" || status === "disabled" || status === "unavailable") {
      details.preventDefault();
    }
  });

  return (
    <Chip.Root
      label={label}
      icon={icon}
      variant={variant ?? groupVariant}
      color={color ?? state.color}
      size={size}
      disabled={isDisabled}
      selectable={isSelectable}
      selected={isSelectable ? isSelected : undefined}
      removable={instance.removable}
      removeLabel={removeLabel ?? `Remove ${label}`}
      removeSlot={removeSlot}
      removeConfirm={tagConfirm}
      agentId={value}
      layout={tagSlot.layout}
      styles={chipStyles}
      onToggle={isSelectable ? handleToggle : undefined}
      onRemove={instance.removable ? handleRemove : undefined}
    >
      {children}
    </Chip.Root>
  );
});

type TextPartProps = PartProps<TagGroupPart> & { children?: string };

const GroupText = memo(function GroupText({
  name,
  children,
  ...props
}: TextPartProps & { name: "label" | "hint" }) {
  const { instance, part } = parts.usePart(props, name);
  const content = children ?? instance[name];
  if (!content) return null;
  const { text, layout, style } = instance.style(part);
  // The label names the tag list, so only the hint stays readable text for VoiceOver and TalkBack.
  return (
    <Semantics accessibilityHidden={name === "label"} layout={layout} style={style}>
      <Text {...text}>{content}</Text>
    </Semantics>
  );
});

function Label(props: TextPartProps) {
  return <GroupText {...props} name="label" />;
}
function Hint(props: TextPartProps) {
  return <GroupText {...props} name="hint" />;
}

export const TagGroup = { Root, Label, Hint, List, Tag };
