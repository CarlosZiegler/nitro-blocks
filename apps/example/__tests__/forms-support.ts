import { createAgentRegistry } from "nitro-blocks/agent";
import { createTestDriver } from "nitro-blocks/testing";

export function mountFormsRegistry() {
  const registry = createAgentRegistry();
  registry.setForeground("forms");
  return { registry, agent: createTestDriver(registry) };
}
