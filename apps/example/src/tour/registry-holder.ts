import type { AgentRegistry } from "nitroui-kit/agent";

let active: AgentRegistry | null = null;

/** The focused component screen's registry, so a tour can act on its controls. */
export const activeRegistry = {
  get: () => active,
  set(registry: AgentRegistry | null) {
    active = registry;
  },
};
