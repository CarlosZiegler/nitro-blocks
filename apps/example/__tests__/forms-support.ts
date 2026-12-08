import { createAgentRegistry } from "nitroui-kit/agent";
import { createTestDriver } from "nitroui-kit/testing";

export function mountFormsRegistry() {
  const registry = createAgentRegistry();
  registry.setForeground("forms");
  return { registry, agent: createTestDriver(registry) };
}
