import type { ActionStatus, ChangeStatus } from "../core";

export const REDACTED = "[redacted]";

export type SafeValue = string | boolean | number | null;
export type AgentQuery = { within?: string; role?: string; name?: string; text?: string };
export type AgentStep = { ref: string; action: string; args?: unknown };
export type Confirmation = { message: string; approveLabel: string; cancelLabel: string };
export type AgentAction = {
  prepare: (args: unknown) => (() => ChangeStatus | Promise<ChangeStatus>) | undefined;
  /** A function selects the prompt from the arguments, such as the pressed menu item. */
  confirm?: Confirmation | ((args: unknown) => Confirmation | undefined);
};
export type AgentControl = {
  component: string;
  role: string;
  name: string;
  text?: string;
  value?: SafeValue;
  range?: { min: number; max: number; step?: number };
  state?: { disabled?: boolean; selected?: boolean; checked?: boolean | "mixed"; busy?: boolean };
  secret?: boolean;
  options?: readonly { key: string; name: string }[];
  actions?: Readonly<Record<string, AgentAction>>;
};
export type AgentSnapshotEntry = Omit<AgentControl, "actions" | "secret"> & {
  ref: string;
  scope: string;
  actions: { name: string; confirm: boolean }[];
};
type Failure =
  | Exclude<ActionStatus, "accepted">
  | "requested"
  | "invalid-step"
  | "stale-ref"
  | "invalid-arguments"
  | "confirmation-required"
  | "cancelled"
  | "failed";
export type AgentStepResult = { status: "accepted" | Failure };

type PendingConfirmation = { approved: Promise<boolean>; cancel(): void };
export type Confirm = (confirmation: Confirmation) => PendingConfirmation;

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function parseStep(input: unknown): AgentStep | undefined {
  if (!isRecord(input) || typeof input.ref !== "string" || typeof input.action !== "string") {
    return undefined;
  }
  return { ref: input.ref, action: input.action, args: input.args };
}

/** Define a typed dispatcher and its argument parser at the same boundary. */
export function action<Args>(
  accepts: (args: unknown) => args is Args,
  run: (args: Args, source: "agent") => ChangeStatus | Promise<ChangeStatus>,
  confirm?: Confirmation | ((args: Args) => Confirmation | undefined),
): AgentAction {
  return {
    confirm:
      typeof confirm === "function"
        ? (args) => (accepts(args) ? confirm(args) : undefined)
        : confirm,
    prepare(args) {
      if (accepts(args)) return () => run(args, "agent");
    },
  };
}

export function noArgs(input: unknown): input is undefined {
  return input === undefined;
}

let registrySequence = 0;

export function createRegistry(confirm?: Confirm) {
  type Binding = {
    route: string;
    scopes: readonly string[];
    read: () => AgentControl;
    secretScope: boolean;
  };
  const registryId = ++registrySequence;
  const bindings = new Set<Binding>();
  const refs = new Map<string, Binding>();
  const currentRefs = new Map<Binding, string>();
  let generation = 0;
  let foreground: string | null = null;
  let foregroundRoute: string | null = null;
  const presentations: { route: string; key: string }[] = [];
  let pending: { binding: Binding; cancel(): void } | undefined;

  function assignRef(binding: Binding) {
    const ref = `control.${registryId}.${++generation}`;
    refs.set(ref, binding);
    currentRefs.set(binding, ref);
  }

  function refreshForeground() {
    const route =
      presentations.findLast((entry) => entry.route === foregroundRoute)?.key ?? foregroundRoute;
    if (foreground === route) return;
    foreground = route;
    pending?.cancel();
    refs.clear();
    currentRefs.clear();
    for (const binding of bindings) {
      if (binding.route === route) assignRef(binding);
    }
  }

  function setForeground(route: string | null) {
    foregroundRoute = route;
    refreshForeground();
  }

  function present(route: string, key: string) {
    const presentation = { route, key };
    presentations.push(presentation);
    refreshForeground();
    return () => {
      const index = presentations.indexOf(presentation);
      if (index >= 0) presentations.splice(index, 1);
      refreshForeground();
    };
  }

  function register(route: string, scopes: readonly string[], read: () => AgentControl, secretScope = false) {
    const binding = { route, scopes: [...scopes], read, secretScope };
    bindings.add(binding);
    if (route === foreground) assignRef(binding);
    return () => {
      bindings.delete(binding);
      const ref = currentRefs.get(binding);
      if (ref !== undefined) refs.delete(ref);
      currentRefs.delete(binding);
      if (pending?.binding === binding) pending.cancel();
    };
  }

  function allowed(control: AgentControl, name: string, secretScope: boolean) {
    if ((secretScope || control.secret) && name !== "focus") return undefined;
    return control.actions && Object.hasOwn(control.actions, name)
      ? control.actions[name]
      : undefined;
  }

  function collect(query: AgentQuery = {}): AgentSnapshotEntry[] {
    const result: AgentSnapshotEntry[] = [];
    const includes = (value: string, term: string) =>
      value.toLocaleLowerCase().includes(term.toLocaleLowerCase());

    for (const [ref, binding] of refs) {
      if (
        query.within !== undefined &&
        query.within !== binding.route &&
        !binding.scopes.includes(query.within)
      )
        continue;

      const control = binding.read();
      const { role, component, state } = control;
      const secret = binding.secretScope || control.secret;
      const name = binding.secretScope ? REDACTED : control.name;
      const text = secret ? undefined : control.text;
      const options = secret ? undefined : control.options?.map((option) => ({ ...option }));
      if (query.role !== undefined && query.role !== role) continue;
      if (
        query.name !== undefined &&
        !includes(name, query.name) &&
        !options?.some((option) => includes(option.name, query.name ?? ""))
      )
        continue;
      if (
        query.text !== undefined &&
        ![
          name,
          text ?? "",
          ...(options?.flatMap((option) => [option.name, option.key]) ?? []),
        ].some((value) => includes(value, query.text ?? ""))
      )
        continue;

      const actions =
        state?.disabled || state?.busy
          ? []
          : Object.keys(control.actions ?? {}).flatMap((name) => {
              const definition = allowed(control, name, binding.secretScope);
              return definition ? [{ name, confirm: Boolean(definition.confirm) }] : [];
            });
      result.push({
        ref,
        component,
        role,
        name,
        scope: binding.scopes.at(-1) ?? binding.route,
        value: secret ? REDACTED : control.value,
        ...(control.range && !secret ? { range: { ...control.range } } : {}),
        state: state && (secret ? { disabled: state.disabled, busy: state.busy } : { ...state }),
        text,
        options,
        actions,
      });
    }
    return result;
  }

  async function execute(step: AgentStep): Promise<AgentStepResult> {
    const binding = refs.get(step.ref);
    if (!binding) return { status: "stale-ref" };
    const control = binding.read();
    if (control.state?.disabled || control.state?.busy) return { status: "disabled" };
    const definition = allowed(control, step.action, binding.secretScope);
    if (!definition) return { status: "unavailable" };
    if (pending) return { status: "confirmation-required" };

    try {
      const dispatch = definition.prepare(step.args);
      if (!dispatch) return { status: "invalid-arguments" };
      const confirmation =
        typeof definition.confirm === "function"
          ? definition.confirm(step.args)
          : definition.confirm;
      if (confirmation) {
        if (!confirm) return { status: "confirmation-required" };
        const prompt = confirm(confirmation);
        let invalidate: () => void = () => {};
        const cancelled = new Promise<boolean>((resolve) => {
          invalidate = () => resolve(false);
        });
        pending = {
          binding,
          cancel() {
            invalidate();
            prompt.cancel();
          },
        };
        try {
          const approved = await Promise.race([prompt.approved, cancelled]);
          if (refs.get(step.ref) !== binding) return { status: "stale-ref" };
          if (!approved) return { status: "cancelled" };
        } finally {
          pending = undefined;
        }
        const current = binding.read();
        if (current.state?.disabled || current.state?.busy) return { status: "disabled" };
        if (allowed(current, step.action, binding.secretScope) !== definition) return { status: "unavailable" };
      }
      return { status: await dispatch() };
    } catch {
      return { status: "failed" };
    }
  }

  return {
    register,
    setForeground,
    present,
    snapshot: () => collect(),
    query: (query: AgentQuery) => collect(query),
    async act(input: unknown): Promise<AgentStepResult[]> {
      if (!isRecord(input) || !Array.isArray(input.steps)) return [{ status: "invalid-step" }];
      const results: AgentStepResult[] = [];
      for (const rawStep of input.steps) {
        const step = parseStep(rawStep);
        const result: AgentStepResult = step ? await execute(step) : { status: "invalid-step" };
        results.push(result);
        if (result.status !== "accepted") break;
      }
      return results;
    },
  };
}

export type AgentRegistry = ReturnType<typeof createRegistry>;
