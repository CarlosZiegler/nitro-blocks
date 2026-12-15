import { useCallback, useLayoutEffect, useReducer, useRef } from "react";
import type { ActionStatus, ChangeStatus } from "./index";

export type SettleChange = <Value>(
  status: ChangeStatus,
  requested: Value,
  read: () => Value,
) => Promise<ActionStatus>;

/** A controlled request shares this render with its owner; read the value after the commit. */
export function useSettleChange(): SettleChange {
  const waiters = useRef(new Set<() => void>());
  const mounted = useRef(false);
  const [, render] = useReducer((revision: number) => revision + 1, 0);
  const complete = useCallback(() => {
    const pending = [...waiters.current];
    waiters.current.clear();
    pending.forEach((resolve) => resolve());
  }, []);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      complete();
    };
  }, [complete]);
  useLayoutEffect(complete);

  return useCallback<SettleChange>(async (status, requested, read) => {
    if (status !== "requested") return status;
    if (!mounted.current) return "unavailable";
    await new Promise<void>((resolve) => {
      waiters.current.add(resolve);
      render();
    });
    if (!mounted.current) return "unavailable";
    return Object.is(read(), requested) ? "accepted" : "refused";
  }, []);
}
