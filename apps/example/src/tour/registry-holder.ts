import type { AgentRegistry } from "nitro-blocks/agent";

let active: AgentRegistry | null = null;

/** The focused component screen's registry, so a tour can act on its controls. */
export const activeRegistry = {
  get: () => active,
  set(registry: AgentRegistry | null) {
    active = registry;
  },
};
