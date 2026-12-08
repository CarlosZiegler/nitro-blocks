import { useCallback, useLayoutEffect, useReducer, useRef, useState } from "react";
import type { ActionStatus, ChangeStatus } from "../../core";
import { useValueSnapshot, type SnapshotSource } from "../../core/value-store";

type Pending<Value> = {
  expected: Value;
  resolve(status: ActionStatus): void;
};

type Settle<Value> = (status: ChangeStatus, expected: Value) => ActionStatus | Promise<ActionStatus>;

export function useNativeValue<
  Options,
  Value,
  Model extends { snapshot: SnapshotSource<Value>; get(): Value; isCurrent?(value: Value): boolean },
>(
  options: Options,
  createModel: (options: () => Options, changed: () => void, settle: Settle<Value>) => Model & { get(): Value },
  write: (value: Value) => void,
) {
  const committed = useRef(options);
  const pending = useRef<Pending<Value>[]>([]);
  const [, reconcile] = useReducer((revision: number) => revision + 1, 0);
  const settle = useCallback<Settle<Value>>((status, expected) => {
    if (status !== "requested") return status;
    return new Promise((resolve) => {
      pending.current.push({ expected, resolve });
      reconcile();
    });
  }, []);
  const [model] = useState(() => createModel(() => committed.current, reconcile, settle));

  const localValue = useValueSnapshot(model.snapshot);

  useLayoutEffect(() => {
    committed.current = options;
    const value = model.get();
    write(value);
    for (const request of pending.current.splice(0)) {
      const accepted = model.isCurrent?.(request.expected) ?? Object.is(request.expected, value);
      request.resolve(accepted ? "accepted" : "refused");
    }
  });

  useLayoutEffect(
    () => () => {
      for (const request of pending.current.splice(0)) request.resolve("refused");
    },
    [],
  );

  return { model, settle, localValue };
}
