import { expect, it, render, waitFor } from "nitro-ui-harness";
import { useState } from "react";
import { View, type ViewRef } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import {
  DataTable,
  dataTablePrimitive,
  type DataTableColumn,
  type DataTableLabels,
  type DataTableSort,
} from "nitro-blocks/data-table";
import { createTestDriver } from "nitro-blocks/testing";
import { createTheme, ThemeProvider } from "nitro-blocks/theme";
import { useDataTable } from "../../../packages/nitro-blocks/src/components/data-table/use-data-table";

type Row = { id: string; name: string; amount: number };

const labels: DataTableLabels = {
  sortedAscending: "Sorted ascending",
  sortedDescending: "Sorted descending",
  sortHint: "Sorts the table",
  sortAnnouncement: (header, direction) => `Sorted by ${header}, ${direction ?? "none"}`,
  selectRow: (row) => `Select ${row}`,
  selectAll: "Select all rows",
  someSelected: "Some selected",
  rowPosition: (position, total) => `Row ${position} of ${total}`,
  loading: "Loading",
  emptyTitle: "No rows",
  errorTitle: "Could not load",
  retry: "Try again",
  page: (page, pages) => `Page ${page} of ${pages}`,
  previousPage: "Previous page",
  nextPage: "Next page",
  rowActions: (row) => `Actions for ${row}`,
  cancel: "Cancel",
};

const columns: DataTableColumn<Row>[] = [
  { key: "name", header: "Name", sortable: true },
  { key: "amount", header: "Amount", sortable: true },
];

it("applies the theme's root size for the table density and lets the instance override it", async () => {
  const theme = createTheme({
    components: {
      dataTable: {
        parts: { root: { layout: { flex: 0, width: 180 } } },
        variants: { striped: { root: { layout: { width: 200 } } } },
        sizes: { compact: { root: { layout: { width: 220 } } } },
      },
    },
  });
  let spacer: ViewRef | null = null;
  const example = (instanceWidth?: number) => (
    <ThemeProvider theme={theme} scheme="light">
      <View layout={{ flexDirection: "row", width: 320, height: 240 }}>
        <DataTable.Root
          label="Themed table"
          labels={labels}
          columns={columns}
          rows={rowsOf(1)}
          rowKey={(row) => row.id}
          presentation="table"
          variant="striped"
          density="compact"
          styles={instanceWidth === undefined ? undefined : {
            root: () => ({ layout: { width: instanceWidth } }),
          }}
        />
        <View ref={(view) => { spacer = view; }} layout={{ flex: 1 }} />
      </View>
    </ThemeProvider>
  );
  const mounted = await render(example());
  await waitFor(() => expect(spacer?.getFrame().width).toBeCloseTo(100, 0));
  await mounted.rerender(example(230));
  await waitFor(() => expect(spacer?.getFrame().width).toBeCloseTo(90, 0));
});

function rowsOf(count: number): Row[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `r${index}`,
    name: `Row ${String(index).padStart(5, "0")}`,
    amount: (index * 7919) % 1000,
  }));
}

function table(registry: ReturnType<typeof createAgentRegistry>, element: React.ReactNode) {
  return (
    <AgentProvider registry={registry} route="table">
      <ThemeProvider scheme="light">
        <View layout={{ width: 390, height: 640 }}>{element}</View>
      </ThemeProvider>
    </AgentProvider>
  );
}

it("sorts, selects and presses through the agent, the controller and the row checkboxes", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("table");
  const agent = createTestDriver(registry);
  const api = dataTablePrimitive.createApi();
  const sorts: (DataTableSort | null)[] = [];
  const selections: [readonly string[], ActionSource][] = [];
  const presses: string[] = [];
  const mounted = await render(
    table(
      registry,
      <DataTable.Root
        label="Ledger"
        labels={labels}
        api={api}
        columns={columns}
        rows={rowsOf(5)}
        rowKey={(row) => row.id}
        presentation="table"
        selectionMode="multiple"
        onSortChange={(sort) => sorts.push(sort)}
        onSelectionChange={(keys, details) => selections.push([keys, details.source])}
        onRowPress={(row, details) => presses.push(`${row.id}:${details.source}`)}
      />,
    ),
  );
  const entry = () => agent.query({ role: "table", name: "Ledger" })[0];
  await waitFor(() => {
    if (!agent.query({ role: "checkbox", name: "Select Row 00002" })[0]) throw new Error("rows not bound yet");
  });
  const ledger = entry();
  if (!ledger) throw new Error("Missing table");
  expect(ledger.options?.length).toBe(5);

  expect(await agent.act({ steps: [{ ref: ledger.ref, action: "sort", args: { column: "amount", direction: "descending" } }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(sorts).toEqual([{ column: "amount", direction: "descending" }]);
  expect(entry()?.value).toBe("amount descending");
  expect(api.current?.sort("amount")).toBe("accepted");
  expect(api.current?.sort("missing")).toBe("unavailable");

  expect(await agent.act({ steps: [{ ref: ledger.ref, action: "select", args: { key: "r3" } }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(api.current?.selectAll()).toBe("accepted");
  expect(selections.map(([keys, source]) => `${keys.length}:${source}`)).toEqual(["1:agent", "5:api"]);
  await waitFor(() => {
    if (agent.query({ role: "checkbox", name: "Select all rows" })[0]?.state?.checked !== true) {
      throw new Error("header checkbox not checked yet");
    }
  });

  expect(await agent.act({ steps: [{ ref: ledger.ref, action: "pressRow", args: { key: "r1" } }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(api.current?.pressRow("r0")).toBe("accepted");
  expect(presses).toEqual(["r1:agent", "r0:api"]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
});

it("pages through rows and keeps a 10,000-row table responsive", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("table");
  const agent = createTestDriver(registry);
  const api = dataTablePrimitive.createApi();
  const paged = await render(
    table(
      registry,
      <DataTable.Root label="Paged" labels={labels} api={api} columns={columns} rows={rowsOf(25)} rowKey={(row) => row.id} pageSize={10} />,
    ),
  );
  await waitFor(() => {
    if (!agent.query({ role: "button", name: "Next page" })[0]) throw new Error("page bar missing");
  });
  expect(api.current?.nextPage()).toBe("accepted");
  expect(api.current?.setPage(9)).toBe("accepted");
  await waitFor(() => {
    const options = agent.query({ role: "table", name: "Paged" })[0]?.options ?? [];
    if (options[0]?.key !== "r20" || options.length !== 5) throw new Error("not on the last page yet");
  });
  await paged.unmount();

  const rows = rowsOf(10_000);
  const started = Date.now();
  const large = await render(
    table(
      registry,
      <DataTable.Root label="Large" labels={labels} api={api} columns={columns} rows={rows} rowKey={(row) => row.id} />,
    ),
  );
  await waitFor(() => {
    if ((agent.query({ role: "table", name: "Large" })[0]?.options?.length ?? 0) !== 100) throw new Error("not mounted");
  });
  expect(Date.now() - started).toBeLessThan(3000);
  const sortStarted = Date.now();
  expect(api.current?.sort("amount", "descending")).toBe("accepted");
  expect(api.current?.scrollToRow("r9999")).toBe("accepted");
  expect(Date.now() - sortStarted).toBeLessThan(1000);
  await large.unmount();
});

it("shows the empty and error states and refuses changes while disabled", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("table");
  const agent = createTestDriver(registry);
  const api = dataTablePrimitive.createApi();
  let retried = 0;
  const mounted = await render(
    table(
      registry,
      <DataTable.Root
        label="Errors"
        labels={labels}
        api={api}
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        status="error"
        onRetry={() => {
          retried += 1;
        }}
      />,
    ),
  );
  const retry = agent.query({ role: "button", name: "Try again" })[0];
  if (!retry) throw new Error("Missing retry button");
  expect(await agent.act({ steps: [{ ref: retry.ref, action: "press" }] })).toEqual([{ status: "accepted" }]);
  expect(retried).toBe(1);
  await mounted.rerender(
    table(
      registry,
      <DataTable.Root label="Errors" labels={labels} api={api} columns={columns} rows={rowsOf(3)} rowKey={(row) => row.id} disabled selectionMode="multiple" />,
    ),
  );
  expect(api.current?.sort("name")).toBe("disabled");
  expect(api.current?.select("r1")).toBe("disabled");
  await mounted.unmount();
});

it("preserves selection from other server pages when the header selects and clears its page", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("table");
  const agent = createTestDriver(registry);
  const api = dataTablePrimitive.createApi();
  const rows = rowsOf(4);
  const selections: (readonly string[])[] = [];
  const example = (page: number) => table(registry, (
    <DataTable.Root
      label="Server pages"
      labels={labels}
      api={api}
      columns={columns}
      rows={rows.slice((page - 1) * 2, page * 2)}
      rowKey={(row) => row.id}
      page={page}
      pageSize={2}
      totalRows={4}
      presentation="table"
      selectionMode="multiple"
      onSelectionChange={(keys) => selections.push(keys)}
    />
  ));
  const mounted = await render(example(1));
  expect(api.current?.selectAll()).toBe("accepted");
  await mounted.rerender(example(2));
  const header = () => agent.query({ role: "checkbox", name: "Select all rows" })[0];
  await waitFor(() => expect(header()?.state?.checked).toBe(false));
  const ref = header()!.ref;
  expect(await agent.act({ steps: [{ ref, action: "toggle" }] })).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(header()?.state?.checked).toBe(true));
  expect(await agent.act({ steps: [{ ref, action: "toggle" }] })).toEqual([{ status: "accepted" }]);
  expect(selections).toEqual([["r0", "r1"], ["r0", "r1", "r2", "r3"], ["r0", "r1"]]);
  expect(api.current?.clearSelection()).toBe("accepted");
  expect(selections.at(-1)).toEqual([]);
  await mounted.unmount();
});

it("anchors only after a requested page commits with the row", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("table");
  const agent = createTestDriver(registry);
  const api = dataTablePrimitive.createApi();
  const rows = rowsOf(25);
  const anchors: string[] = [];
  const sources: ActionSource[] = [];
  const onScroll = (key: string) => anchors.push(key);
  type Policy = "disabled" | "cancel" | "ignore" | "apply";
  function Probe({ policy }: { policy: Policy }) {
    const [page, setPage] = useState(1);
    useDataTable({
      label: "Scroll probe",
      labels,
      api,
      columns,
      rows,
      rowKey: (row) => row.id,
      page,
      pageSize: 10,
      disabled: policy === "disabled",
      onPageChange(next, details) {
        sources.push(details.source);
        if (policy === "cancel") details.preventDefault();
        if (policy === "apply") setPage(next);
      },
    }, onScroll);
    return null;
  }
  const example = (policy: Policy) => table(registry, <Probe policy={policy} />);
  const mounted = await render(example("disabled"));
  expect(api.current?.scrollToRow("r20", "user")).toBe("disabled");

  await mounted.rerender(example("cancel"));
  expect(api.current?.scrollToRow("r20", "user")).toBe("refused");
  const ref = agent.query({ role: "table", name: "Scroll probe" })[0]!.ref;
  const scroll = () => agent.act({ steps: [{ ref, action: "scrollToRow", args: { key: "r20" } }] });
  await mounted.rerender(example("ignore"));
  expect(await scroll()).toEqual([{ status: "refused" }]);
  expect(anchors).toEqual([]);

  await mounted.rerender(example("apply"));
  expect(await scroll()).toEqual([{ status: "accepted" }]);
  expect(anchors).toEqual(["r20"]);
  expect(sources).toEqual(["user", "agent", "agent"]);
  expect(agent.query({ role: "table", name: "Scroll probe" })[0]?.options?.[0]?.key).toBe("r20");
  await mounted.unmount();
});
