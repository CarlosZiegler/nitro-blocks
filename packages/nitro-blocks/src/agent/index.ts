import {
  createContext,
  createElement,
  useContext,
  useLayoutEffect,
  useId,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { startNativeConfirmation } from "../native/semantics/service";
import { createRegistry, type AgentControl, type AgentRegistry } from "./registry";

export { action, noArgs, REDACTED } from "./registry";
export type {
  AgentAction,
  AgentControl,
  AgentQuery,
  AgentRegistry,
  AgentSnapshotEntry,
  AgentStep,
  AgentStepResult,
  Confirmation,
} from "./registry";

export function createAgentRegistry(): AgentRegistry {
  return createRegistry(startNativeConfirmation);
}

type BoundScope = {
  registry: AgentRegistry;
  route: string;
  foregroundRoute?: string;
  scopes: readonly string[];
  secret: boolean;
  discoverable: boolean;
};
const Context = createContext<BoundScope | undefined>(undefined);

export function AgentProvider({
  registry,
  route,
  children,
}: {
  registry: AgentRegistry;
  route: string;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({ registry, route, scopes: [], secret: false, discoverable: true }),
    [registry, route],
  );
  return createElement(Context.Provider, { value }, children);
}

export function AgentScope({
  id,
  secret = false,
  discoverable = true,
  children,
}: {
  id: string;
  secret?: boolean;
  discoverable?: boolean;
  children: ReactNode;
}) {
  const parent = useContext(Context);
  const value = useMemo(
    () =>
      parent && {
        ...parent,
        scopes: [...parent.scopes, id],
        secret: parent.secret || secret,
        discoverable: parent.discoverable && discoverable,
      },
    [parent, id, secret, discoverable],
  );
  return createElement(Context.Provider, { value }, children);
}

/** Report whether the current control sits inside a secret AgentScope. */
export function useAgentSecret(): boolean {
  return useContext(Context)?.secret ?? false;
}

/** Change identity when a reusable native cell binds a different record. */
export function useAgentControl(
  identity: string | undefined,
  control: AgentControl,
  /** False withdraws the control, e.g. while a removed toast fades out. */
  options?: { discoverable?: boolean },
) {
  const scope = useContext(Context);
  const latest = useRef(control);
  // Commit-phase update: a render React throws away must not reach the registry.
  useLayoutEffect(() => {
    latest.current = control;
  });
  const registry = scope?.registry;
  const route = scope?.route;
  const scopes = scope?.scopes;
  const secret = scope?.secret;
  const discoverable = scope?.discoverable !== false && options?.discoverable !== false;
  useLayoutEffect(() => {
    if (!registry || route === undefined || !scopes || !discoverable) return;
    return registry.register(route, scopes, () => latest.current, secret);
  }, [registry, route, scopes, secret, identity, discoverable]);
}

/** Register controls in the top presentation while suspending their background route. */
export function AgentPresentation({
  active = true,
  children,
}: {
  active?: boolean;
  children: ReactNode;
}) {
  const parent = useContext(Context);
  const key = useId();
  const registry = parent?.registry;
  const foregroundRoute = parent?.foregroundRoute ?? parent?.route;
  const value = useMemo(
    () => parent && { ...parent, route: key, foregroundRoute },
    [parent, key, foregroundRoute],
  );
  useLayoutEffect(() => {
    if (active && registry && foregroundRoute !== undefined)
      return registry.present(foregroundRoute, key);
  }, [active, registry, foregroundRoute, key]);
  return createElement(Context.Provider, { value }, children);
}
