import { useLayoutEffect, useMemo, useRef } from "react";
import type { ActionStatus } from "../core";
import { action, type Confirmation } from "./registry";

type Choice = {
  id: string;
  label: string;
  disabled?: boolean;
  destructive?: boolean;
  confirm?: Confirmation;
};

export function useChoiceAction(
  choices: readonly Choice[] | undefined,
  press: (id: string, source: "agent") => ActionStatus,
) {
  const policies = choices?.map(({ id, label, disabled, destructive, confirm }) => [
    id,
    label,
    !!disabled,
    !!destructive,
    confirm?.message,
    confirm?.approveLabel,
    confirm?.cancelLabel,
  ]);
  const revision = JSON.stringify(policies ?? []);
  const latest = useRef({ choices, revision });
  useLayoutEffect(() => {
    latest.current = { choices, revision };
  });
  const confirmable = !!choices?.some((choice) => !choice.disabled && choice.confirm);
  return useMemo(
    () =>
      action(
        (id): id is string => typeof id === "string",
        (id, source) => (latest.current.revision === revision ? press(id, source) : "unavailable"),
        confirmable
          ? (id) =>
              latest.current.choices?.find((choice) => choice.id === id && !choice.disabled)
                ?.confirm
          : undefined,
      ),
    [confirmable, press, revision],
  );
}
