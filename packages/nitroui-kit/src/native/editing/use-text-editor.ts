import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import type { ChangeStatus } from "../../core";
import { createSnapshotStore, useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import { announce } from "../semantics/service";
import {
  createTextModel,
  errorAnnouncement,
  ownerDecision,
  spokenText,
  type EditorHandle,
  type SpokenText,
  type TextOptions,
  type TextPolicy,
} from "./text-model";

const unobservedText = createSnapshotStore("");

/**
 * Binds one text model to a native editor and keeps both on the value the owner committed.
 * A secret editor passes `observed: false`, so its text never enters React state.
 */
export function useTextEditor(
  options: TextOptions & { error?: string },
  multiline: boolean,
  observed = true,
  policy?: TextPolicy,
) {
  const committed = useRef(options);
  const committedPolicy = useRef(policy);
  const active = useRef(false);
  const editor = useRef<EditorHandle | null>(null);
  const settleChange = useSettleChange();
  const spokenError = useRef(options.error);
  const [focused, setFocused] = useState(false);
  const notify = useRef(() => {});
  const [model] = useState(() =>
    createTextModel(
      () => committed.current,
      multiline,
      () => editor.current,
      () => notify.current(),
      () => active.current,
      () => committedPolicy.current,
    ),
  );
  // Every settled edit schedules reconciliation, including a refused edit.
  const [, reconcile] = useReducer((revision: number) => revision + 1, 0);
  useLayoutEffect(() => {
    notify.current = reconcile;
  }, [reconcile]);

  useLayoutEffect(() => {
    committed.current = options;
    committedPolicy.current = policy;
    const value = model.get();
    editor.current?.setValue(value);
    model.reconcile();
  });

  useLayoutEffect(
    () => {
      active.current = true;
      return () => {
        active.current = false;
      };
    },
    [],
  );

  const { error } = options;
  useEffect(() => {
    const message = errorAnnouncement(spokenError.current, error);
    spokenError.current = error;
    if (message) announce(message);
  }, [error]);

  const bind = useCallback(
    (view: EditorHandle | null) => {
      editor.current = view;
      view?.setValue(model.get());
    },
    [model],
  );

  /** A controlled owner may commit its own version of the requested edit. */
  const settle = useCallback((status: ChangeStatus, expected: string) => {
    if (status !== "requested") return status;
    const previous = model.get();
    return settleChange<string | undefined>(status, expected, () =>
      ownerDecision(expected, previous, model.get()) === "accepted" ? expected : undefined);
  }, [model, settleChange]);

  const localValue = useValueSnapshot(observed ? model.snapshot : unobservedText);
  const current = observed ? options.value ?? localValue : "";
  return { model, value: policy?.normalize(current) ?? current, bind, settle, focused, setFocused };
}

export type ShownText = SpokenText & { counter?: string; label?: string };
export type ShowText = (name: keyof ShownText, text: string | undefined) => void;

/**
 * What the native editor says for its hint and error. A part given its own text reports it
 * through `show`, so the editor speaks what is on screen instead of a prop nobody set.
 */
export function useSpokenText(root: SpokenText) {
  const [shown, setShown] = useState<ShownText>({});
  const show = useCallback<ShowText>((name, text) => {
    setShown((previous) => (previous[name] === text ? previous : { ...previous, [name]: text }));
  }, []);
  return { ...spokenText(root, shown), counter: shown.counter, shownLabel: shown.label, show };
}

/** Reports the text a part shows in place of the root's prop, and withdraws it on unmount. */
export function useShownText(
  show: ShowText,
  name: keyof ShownText | undefined,
  text: string | undefined,
) {
  useLayoutEffect(() => {
    if (name === undefined || text === undefined) return;
    show(name, text);
    return () => show(name, undefined);
  }, [show, name, text]);
}
