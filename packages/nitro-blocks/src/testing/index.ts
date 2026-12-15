import {
  createRegistry,
  type AgentQuery,
  type AgentRegistry,
  type AgentStep,
  type Confirm,
} from "../agent/registry";

export function createTestRegistry(confirm?: Confirm): AgentRegistry {
  return createRegistry(confirm);
}

export function createTestDriver(registry: AgentRegistry) {
  return {
    snapshot: registry.snapshot,
    query: (query: AgentQuery) => registry.query(query),
    act: (request: { steps: readonly AgentStep[] }) => registry.act(request),
  };
}
