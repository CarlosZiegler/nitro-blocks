import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider } from "nitro-blocks/agent";
import { SearchField, searchFieldPrimitive } from "nitro-blocks/search-field";
import { ThemeProvider } from "nitro-blocks/theme";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";
import { mountFormsRegistry } from "./forms-support";

it("submits from the native Search key and supports cancel in the opaque fallback", async () => {
  const api = searchFieldPrimitive.createApi();
  const probe = new EditorProbe();
  const { registry, agent } = mountFormsRegistry();
  const submitted: string[] = [];
  const example = (glass: boolean) => (
    <ThemeProvider scheme="light" glass={glass}>
      <AgentProvider registry={registry} route="forms">
        <SearchField.Root variant="glass" label="Catalog search" clearLabel="Clear search" cancelLabel="Cancel"
          defaultValue="Ceramics" api={api}
          onSubmit={(query, details) => { submitted.push(`${details.source}:${query}`); }} />
      </AgentProvider>
    </ThemeProvider>
  );
  const mounted = await render(example(true));
  expect(api.current?.focus()).toBe("accepted");
  expect(probe.read()).toMatchObject({ searchReturnKey: true, text: "Ceramics" });
  expect(probe.pressReturn(false)).toBe(true);
  await waitFor(() => expect(submitted).toEqual(["user:Ceramics"]));
  await mounted.rerender(example(false));
  expect(api.current?.focus()).toBe("accepted");
  expect(probe.read().text).toBe("Ceramics");
  const field = agent.query({ role: "search" })[0]!;
  expect((await agent.act({ steps: [{ ref: field.ref, action: "cancel" }] }))[0]).toEqual({ status: "accepted" });
  await waitFor(() => expect(agent.query({ role: "search" })[0]?.value).toBe(""));
});

it("keeps the native editor focused when a controlled cancel is refused and blurs after acceptance", async () => {
  const api = searchFieldPrimitive.createApi();
  const probe = new EditorProbe();
  const { registry, agent } = mountFormsRegistry();
  const requests: string[] = [];
  function Example({ accept }: { accept: boolean }) {
    const [value, setValue] = useState("Ceramics");
    return (
      <AgentProvider registry={registry} route="forms">
        <SearchField.Root label="Catalog search" clearLabel="Clear search" cancelLabel="Cancel" api={api} value={value}
          onValueChange={(next, details) => {
            requests.push(details.source);
            if (accept) setValue(next);
          }} />
      </AgentProvider>
    );
  }
  const mounted = await render(<Example accept={false} />);
  expect(api.current?.focus()).toBe("accepted");
  expect(api.current?.cancel()).toBe("requested");
  const field = agent.query({ role: "search" })[0]!;
  const cancel = () => agent.act({ steps: [{ ref: field.ref, action: "cancel" }] });
  expect(await cancel()).toEqual([{ status: "refused" }]);
  expect(probe.read().text).toBe("Ceramics");
  expect(probe.type("!")).toBe(true);
  await waitFor(() => expect(probe.read().text).toBe("Ceramics"));

  await mounted.rerender(<Example accept />);
  expect(await cancel()).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(probe.read().text).toBe(""));
  expect(probe.type("!")).toBe(false);
  expect(requests).toEqual(["api", "agent", "user", "agent"]);
});
