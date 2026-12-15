import { useState } from "react";
import { expect, it, render } from "nitro-ui-harness";
import { AgentProvider } from "nitro-blocks/agent";
import { registerView } from "nitro-ui-renderer";
import { SummaryList, type SummaryListCopyDetails } from "nitro-blocks/summary-list";
import { createTestDriver, createTestRegistry } from "nitro-blocks/testing";
import { NativeSemanticsView } from "../../../packages/nitro-blocks/src/native/semantics/NativeSemanticsView.nitro";

it("lets an owner refuse or accept a receipt group disclosure through the agent registry", async () => {
  const registry = createTestRegistry();
  registry.setForeground("wallet");
  const agent = createTestDriver(registry);
  function Receipt({ allow }: { allow: boolean }) {
    const [expanded, setExpanded] = useState<readonly string[]>([]);
    return (
      <AgentProvider registry={registry} route="wallet">
        <SummaryList.Root
          label="Receipt"
          value={expanded}
          items={[
            {
              id: "fees",
              label: "Fees",
              rows: [{ id: "network", label: "Network charge", value: "$1.00" }],
            },
          ]}
          onValueChange={(next) => {
            if (allow) setExpanded(next);
          }}
        />
      </AgentProvider>
    );
  }
  const screen = await render(<Receipt allow={false} />);
  const [entry] = agent.query({ name: "Receipt" });
  expect(entry?.options).toEqual([{ key: "fees", name: "Fees" }]);
  const steps = [{ ref: entry!.ref, action: "toggle", args: "fees" }];
  expect(await agent.act({ steps })).toEqual([{ status: "refused" }]);
  await screen.rerender(<Receipt allow />);
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
});

it("reports an accessibility copy with the row ID and interaction method", async () => {
  const elements: NativeSemanticsView[] = [];
  const events: SummaryListCopyDetails[] = [];
  registerView("KitSemantics", () => {
    const element = new NativeSemanticsView();
    elements.push(element);
    return element;
  });
  const screen = await render(
    <SummaryList.Root
      label="Receipt"
      items={[{ id: "reference", label: "Reference", value: "Sample receipt", copyable: true }]}
      onCopy={(details) => events.push(details)}
    />,
  );
  try {
    const row = elements.find((element) => element.label === "Reference");
    row?.actions.find((action) => action.name === "Copy value")?.perform();
    expect(events).toEqual([{ rowId: "reference", reason: "accessibility", source: "user" }]);
  } finally {
    await screen.unmount();
    registerView("KitSemantics", () => new NativeSemanticsView());
  }
});
