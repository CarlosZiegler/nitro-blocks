import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { action, noArgs, useAgentControl } from "../../agent";
import { actionDetails, useStableCallback, type ActionDetails, type ActionSource, type ActionStatus, type ChangeStatus, type Controller } from "../../core";
import { useSettleChange } from "../../core/use-settle-change";
import { createValueStore, useValueSnapshot } from "../../core/value-store";
import { selectionChanged } from "../../native/actions/haptics";
import type { TextCapitalization, TextContentType, TextKeyboard, TextReturnKey } from "../../native/editing/text-editor";
import { isText, useLineEditor } from "../../native/editing/use-line-field";
import { createOverlayController } from "../../native/presentation/overlay-controller";
import { announce } from "../../native/semantics/service";
import {
  canChoose,
  createSuggestionLoader,
  firstChoice,
  toggleKey,
  withListReason,
  type AutocompleteActions,
  type AutocompleteChangeDetails,
  type AutocompleteChangeReason,
  type AutocompleteFilter,
  type AutocompleteItem,
  type AutocompleteLoader,
  type AutocompleteResults,
} from "./primitive";

type AutocompleteBase = {
  /** The field's visible and spoken name. */
  label: string;
  hint?: string;
  error?: string;
  invalid?: boolean;
  placeholder?: string;
  disabled?: boolean;
  keyboard?: TextKeyboard;
  contentType?: TextContentType;
  autocapitalize?: TextCapitalization;
  returnKey?: TextReturnKey;
  /** Suggestions the kit filters as the person types. */
  items?: readonly AutocompleteItem[];
  /** Loads suggestions for each query instead, e.g. from a server. */
  loadItems?: AutocompleteLoader;
  /** How `items` match the query. Defaults to `contains`, ignoring case and diacritics. */
  filter?: AutocompleteFilter;
  /** Milliseconds `loadItems` waits for typing to pause. Defaults to 250. */
  debounce?: number;
  /** Characters typed before suggestions show. Defaults to 1; 0 lists them on focus. */
  minQueryLength?: number;
  /** Items the source may not return yet, e.g. the labels of an initial `value`. */
  selectedItems?: readonly AutocompleteItem[];
  /** Accept text that matches no suggestion. Defaults to `false`: the value is always a suggestion. */
  allowsCustomValue?: boolean;
  /** Called with free text the person commits when `allowsCustomValue` is set. */
  onCustomValue?(text: string, details: ActionDetails): void;
  inputValue?: string;
  defaultInputValue?: string;
  onInputValueChange?(text: string, details: ActionDetails): void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?(open: boolean, details: AutocompleteChangeDetails): void;
  /** Localized name of the clear button. */
  clearLabel: string;
  /** Shown while suggestions load. */
  loadingLabel: string;
  /** Shown and announced when nothing matches. */
  emptyLabel: string;
  /** Shown and announced when loading fails. */
  errorLabel: string;
  /** Adds a retry button after an error. */
  retryLabel?: string;
  /** Announced when suggestions arrive, e.g. `(n) => \`${n} suggestions\``. */
  resultsLabel(count: number): string;
  /** Announced after a choice, e.g. `(label) => \`${label} selected\``. */
  selectedLabel?(label: string): string;
  api?: Controller<AutocompleteActions>;
  agentId?: string;
};

export type AutocompleteSingleProps = AutocompleteBase & {
  multiple?: false;
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?(key: string | null, details: ActionDetails): void;
};

export type AutocompleteMultipleProps = AutocompleteBase & {
  multiple: true;
  value?: readonly string[];
  defaultValue?: readonly string[];
  onValueChange?(keys: readonly string[], details: ActionDetails): void;
  /** The name of a chip's remove button, e.g. `(label) => \`Remove ${label}\``. */
  removeLabel(label: string): string;
};

export type AutocompleteOptions = AutocompleteSingleProps | AutocompleteMultipleProps;

type Selection = string | null | readonly string[];

const idle: AutocompleteResults = { status: "idle", query: "", items: [] };

/** Seconds of quiet before a result count is spoken, so typing is not talked over. */
const announceDelay = 700;

export function useAutocomplete(props: AutocompleteOptions) {
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const multiple = props.multiple === true;
  const settleChange = useSettleChange();

  // Selection: one key, or a list of keys.
  const [selection] = useState(() => createValueStore<Selection>(() => {
    const current = latest.current;
    return {
      value: current.value,
      defaultValue: current.defaultValue,
      disabled: current.disabled,
      onValueChange: (next, details) => (current.onValueChange as ((value: Selection, details: ActionDetails) => void) | undefined)?.(next, details),
    };
  }, multiple ? [] : null));
  const localValue = useValueSnapshot(selection.snapshot);
  const value = props.value === undefined ? localValue : props.value;
  const keys = useMemo<readonly string[]>(
    () => (Array.isArray(value) ? value : typeof value === "string" ? [value] : []) as readonly string[],
    [value],
  );
  const readKeys = useStableCallback((): readonly string[] => {
    const current = selection.get();
    return Array.isArray(current) ? current : typeof current === "string" ? [current] : [];
  });

  // Every item seen so far, so chips and the committed label survive a new query.
  const known = useRef(new Map<string, AutocompleteItem>());
  for (const item of props.selectedItems ?? []) known.current.set(item.key, item);
  for (const item of props.items ?? []) known.current.set(item.key, item);
  const labelOf = useStableCallback((key: string) => known.current.get(key)?.label ?? key);

  // Suggestions.
  const [results, setResults] = useState<AutocompleteResults>(idle);
  const resultsRef = useRef(results);
  const [loader] = useState(() => createSuggestionLoader(() => latest.current, (next) => {
    resultsRef.current = next;
    for (const item of next.items) known.current.set(item.key, item);
    setResults(next);
  }));
  useEffect(() => () => loader.cancel(), [loader]);

  // List visibility.
  const reason = useRef<AutocompleteChangeReason | undefined>(undefined);
  const [visibility] = useState(() => createOverlayController(
    () => ({
      open: latest.current.open,
      defaultOpen: latest.current.defaultOpen,
      disabled: latest.current.disabled,
      onOpenChange: (open: boolean, details) => latest.current.onOpenChange?.(open, withListReason(details, reason.current)),
    }),
    settleChange,
    () => {},
  ));
  useLayoutEffect(() => visibility.mount(), [visibility]);
  const localOpen = useValueSnapshot(visibility.snapshot);
  const open = props.open ?? localOpen;
  const setOpen = useStableCallback((next: boolean, why: AutocompleteChangeReason | undefined, source: ActionSource): ChangeStatus => {
    if (next === visibility.read()) return "accepted";
    reason.current = why;
    try {
      return next ? visibility.open(source) : visibility.close(source);
    } finally {
      reason.current = undefined;
    }
  });

  // The editor. Text the kit writes (a chosen label, a cleared query) is not a new query.
  const writing = useRef(false);
  const typed = useStableCallback((text: string, source: ActionSource) => {
    loader.request(text);
    const long = text.trim().length >= (latest.current.minQueryLength ?? 1);
    setOpen(long, "input", source);
  });
  const submit = useStableCallback((source: ActionSource) => commitText(source));
  const editor = useLineEditor({
    label: props.label,
    hint: props.hint,
    error: props.error,
    invalid: props.invalid,
    placeholder: props.placeholder,
    disabled: props.disabled,
    keyboard: props.keyboard,
    contentType: props.contentType,
    autocapitalize: props.autocapitalize ?? "none",
    autocorrect: false,
    returnKey: props.returnKey ?? "done",
    value: props.inputValue,
    defaultValue: props.defaultInputValue,
    onValueChange: (text, details) => {
      latest.current.onInputValueChange?.(text, details);
      if (!details.defaultPrevented && !writing.current) typed(text, details.source);
    },
    onSubmit: (_, details) => submit(details.source),
  });
  const { actions: text, state: fieldState, value: inputValue } = editor;
  const write = useStableCallback((next: string, source: ActionSource) => {
    writing.current = true;
    try {
      return text.setValue(next, source);
    } finally {
      writing.current = false;
    }
  });

  const select = useStableCallback((key: string, source: ActionSource): ChangeStatus => {
    const current = latest.current;
    const gate = canChoose(resultsRef.current, key, !!current.disabled);
    if (gate !== "accepted") return gate;
    const item = resultsRef.current.items.find((candidate) => candidate.key === key);
    if (!item) return "unavailable";
    known.current.set(item.key, item);
    const previous = readKeys();
    const status = multiple
      ? selection.change(toggleKey(previous, key), source)
      : selection.change(key, source);
    if (status !== "accepted" && status !== "requested") return status;
    if (source === "user") selectionChanged();
    const chosen = !previous.includes(key) || !multiple;
    if (chosen && current.selectedLabel) announce(current.selectedLabel(item.label));
    if (multiple) {
      write("", source);
      loader.request("");
      if ((current.minQueryLength ?? 1) > 0) setOpen(false, "select", source);
    } else {
      loader.cancel();
      write(item.label, source);
      setOpen(false, "select", source);
      if (source === "user") text.blur(source);
    }
    return status;
  });

  const remove = useStableCallback((key: string, source: ActionSource): ChangeStatus => {
    if (latest.current.disabled) return "disabled";
    const previous = readKeys();
    if (!previous.includes(key)) return "unavailable";
    if (multiple) return selection.change(previous.filter((existing) => existing !== key), source);
    const status = selection.change(null, source);
    if (status === "accepted" || status === "requested") write("", source);
    return status;
  });

  const clear = useStableCallback((source: ActionSource): ChangeStatus => {
    if (latest.current.disabled) return "disabled";
    loader.cancel();
    resultsRef.current = idle;
    setResults(idle);
    setOpen(false, "clear", source);
    const cleared = write("", source);
    if (!multiple && !latest.current.allowsCustomValue && selection.get() !== null) {
      const status = selection.change(null, source);
      if (status !== "accepted") return status;
    }
    return cleared;
  });

  /** The return key: free text when allowed, otherwise the first suggestion. */
  function commitText(source: ActionSource) {
    const current = latest.current;
    const typedText = editor.value.trim();
    if (current.allowsCustomValue && typedText) {
      const listed = resultsRef.current.items.find((item) => item.label.toLowerCase() === typedText.toLowerCase());
      if (listed) {
        select(listed.key, source);
        return;
      }
      const details = actionDetails(source);
      current.onCustomValue?.(typedText, details);
      if (details.defaultPrevented) return;
      loader.cancel();
      setOpen(false, "submit", source);
      if (multiple) {
        known.current.set(typedText, { key: typedText, label: typedText });
        const status = selection.change(toggleKey(readKeys(), typedText), source);
        if (status === "accepted" || status === "requested") write("", source);
      } else {
        if (selection.get() !== null) selection.change(null, source);
        text.blur(source);
      }
      return;
    }
    const first = firstChoice(resultsRef.current);
    if (first) select(first.key, source);
    else {
      setOpen(false, "submit", source);
      if (!multiple) text.blur(source);
    }
  }

  // Focus opens (with `minQueryLength` 0) and blur closes; a strict field shows its value again.
  const focused = fieldState.focused;
  const wasFocused = useRef(focused);
  useEffect(() => {
    if (wasFocused.current === focused) return;
    wasFocused.current = focused;
    const current = latest.current;
    if (focused) {
      if ((current.minQueryLength ?? 1) === 0 || editor.value.trim().length >= (current.minQueryLength ?? 1)) {
        loader.request(editor.value);
        setOpen(true, "focus", "user");
      }
      return;
    }
    setOpen(false, "blur", "user");
    if (!multiple && !current.allowsCustomValue) {
      const key = readKeys()[0];
      const shown = key === undefined ? "" : labelOf(key);
      if (editor.value !== shown) write(shown, "user");
    }
  }, [focused, loader, editor.value, labelOf, multiple, readKeys, setOpen, write]);

  // Speak the outcome of a query once typing pauses.
  const spoken = useRef<AutocompleteResults | undefined>(undefined);
  useEffect(() => {
    if (!focused || !open || results === spoken.current) return;
    if (results.status === "idle" || results.status === "loading") return;
    const timer = setTimeout(() => {
      spoken.current = results;
      const current = latest.current;
      if (results.status === "ready") announce(current.resultsLabel(results.items.length));
      else if (results.status === "empty") announce(current.emptyLabel);
      else announce(current.errorLabel);
    }, announceDelay);
    return () => clearTimeout(timer);
  }, [focused, open, results]);

  const retry = useStableCallback((): ActionStatus => (latest.current.disabled ? "disabled" : loader.retry()));

  const api = useMemo<AutocompleteActions>(() => ({
    open: (source = "api") => {
      loader.request(editor.value);
      return setOpen(true, undefined, source);
    },
    close: (source = "api") => setOpen(false, undefined, source),
    setInputValue: (next, source = "api") => {
      const status = text.setValue(next, source);
      return status;
    },
    select: (key, source = "api") => select(key, source),
    remove: (key, source = "api") => remove(key, source),
    clear: (source = "api") => clear(source),
    focus: (source = "api") => text.focus(source),
    blur: (source = "api") => text.blur(source),
    retry: () => retry(),
  }), [loader, editor.value, setOpen, text, select, remove, clear, retry]);
  useLayoutEffect(() => props.api?.attach(api), [props.api, api]);

  // Agent: the combobox with its query, its listed options and its choices.
  const keyAction = (run: (key: string, source: "agent") => ChangeStatus, expectChosen: boolean) =>
    action((key): key is string => typeof key === "string", (key, source) => {
      const status = run(key, source);
      return settleChange(status, expectChosen ? key : undefined, () =>
        readKeys().includes(key) ? key : undefined);
    });
  const listed = open && results.status !== "idle" ? results.items : undefined;
  useAgentControl(props.agentId, {
    component: "Autocomplete",
    role: "combobox",
    name: props.label,
    value: multiple ? keys.map(labelOf).join(", ") : inputValue,
    text: props.error ?? props.hint,
    state: { disabled: !!props.disabled, busy: results.status === "loading", selected: open },
    options: listed?.filter((item) => !item.disabled).map(({ key, label }) => ({ key, name: label })),
    actions: {
      setValue: action(isText, (next, source) => editor.settle(text.setValue(next, source), next)),
      select: keyAction((key, source) => select(key, source), true),
      remove: keyAction((key, source) => remove(key, source), false),
      clear: action(noArgs, (_, source) => clear(source)),
      focus: action(noArgs, (_, source) => text.focus(source)),
      close: action(noArgs, (_, source) => setOpen(false, undefined, source)),
      ...(results.status === "error" && { retry: action(noArgs, () => retry()) }),
    },
  });

  return {
    editor,
    results,
    open,
    keys,
    multiple,
    labelOf,
    select,
    remove,
    clear,
    retry,
    setOpen,
    api,
  };
}
