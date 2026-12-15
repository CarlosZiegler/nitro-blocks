import { NitroOta } from "nitro-blocks-ota";
import { announce } from "nitro-blocks/semantics";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { OtaUpdateLabels } from "./label-types";
import { createOtaMachine, type OtaClient, type OtaPolicy } from "./machine";
import { manualCheckAnnouncement } from "./announcements";
import { statusText } from "./presentation";

export interface OtaUpdateProviderProps extends OtaPolicy {
  labels: OtaUpdateLabels;
  /** Reading direction of the host app. */
  direction?: "ltr" | "rtl";
  client?: OtaClient;
  children: ReactNode;
}

type Machine = ReturnType<typeof createOtaMachine>;
type Direction = NonNullable<OtaUpdateProviderProps["direction"]>;
const Context = createContext<
  { machine: Machine; labels: OtaUpdateLabels; direction: Direction } | undefined
>(undefined);

export function OtaUpdateProvider({
  client,
  labels,
  direction = "ltr",
  children,
  ...policy
}: OtaUpdateProviderProps) {
  const latest = useRef({ policy, labels });
  useLayoutEffect(() => {
    latest.current = { policy, labels };
  });
  const machine = useMemo<Machine>(
    () =>
      createOtaMachine(
        () => client ?? new NitroOta(),
        () => ({
          ...latest.current.policy,
          onEvent(event) {
            const message = manualCheckAnnouncement(
              event,
              machine.getSnapshot().phase,
              latest.current.labels,
            );
            try {
              if (message) announce(message);
            } finally {
              latest.current.policy.onEvent?.(event);
            }
          },
        }),
      ),
    [client],
  );
  useLayoutEffect(() => {
    machine.refreshCriticalPolicy();
  }, [machine, policy.enforceCritical]);
  const context = useMemo(() => ({ machine, labels, direction }), [machine, labels, direction]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => machine.start());
    return () => {
      cancelAnimationFrame(frame);
      machine.stop();
    };
  }, [machine]);
  return (
    <Context.Provider value={context}>
      <Announcements />
      {children}
    </Context.Provider>
  );
}

function Announcements() {
  const state = useOtaUpdate();
  const { phase, update, critical, labels } = state;
  const message = statusText(state);
  const announced = useRef<{ id: string; phase: "available" | "ready" } | undefined>(undefined);
  useEffect(() => {
    if (!update || (phase !== "available" && phase !== "ready")) return;
    if (announced.current?.id === update.updateId && announced.current.phase === phase) return;
    announced.current = { id: update.updateId, phase };
    announce(critical && phase === "available" ? labels.critical : message);
  }, [critical, labels, message, phase, update]);
  return null;
}

export function useOtaUpdate() {
  const context = useContext(Context);
  if (!context) throw new Error("OTA update controls require an OtaUpdateProvider.");
  const { machine, labels, direction } = context;
  const state = useSyncExternalStore(machine.subscribe, machine.getSnapshot, machine.getSnapshot);
  return {
    ...state,
    labels,
    direction,
    check: machine.check,
    download: machine.download,
    restart: machine.restart,
    dismiss: machine.dismiss,
  };
}
