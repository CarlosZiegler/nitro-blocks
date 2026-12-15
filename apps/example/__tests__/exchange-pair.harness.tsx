import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider } from "nitro-blocks/agent";
import { ExchangePair, exchangePairPrimitive } from "nitro-blocks/exchange-pair";
import { createTestDriver, createTestRegistry } from "nitro-blocks/testing";

it("keeps the agent's quoted rate synchronized with rapid controller swaps", async () => {
  const api = exchangePairPrimitive.createApi();
  const registry = createTestRegistry();
  registry.setForeground("wallet");
  const agent = createTestDriver(registry);
  await render(
    <AgentProvider registry={registry} route="wallet">
      <ExchangePair.Root
        api={api}
        agentId="quote"
        from={{ currency: "USD", minorUnits: 200 }}
        to={{ currency: "EUR", minorUnits: 170 }}
        fromLabel="From"
        toLabel="To"
        swapLabel="Swap"
        rate="USD to EUR"
        reverseRate="EUR to USD"
      />
    </AgentProvider>,
  );
  expect(api.current?.swap()).toBe("accepted");
  await waitFor(() => expect(agent.query({ name: "Swap" })[0]?.value).toBe("EUR to USD"));
  expect(api.current?.swap()).toBe("accepted");
  await waitFor(() => expect(agent.query({ name: "Swap" })[0]?.value).toBe("USD to EUR"));
});
