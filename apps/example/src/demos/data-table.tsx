import { useCallback, useMemo, useState } from "react";
import { Text, View, useSafeAreaInsets } from "nitro-ui-renderer";
import {
  DataTable,
  dataTablePrimitive,
  type DataTableColumn,
  type DataTableDensity,
  type DataTableLabels,
  type DataTablePresentation,
  type DataTableRowAction,
  type DataTableSort,
} from "nitro-blocks/data-table";
import { SegmentedControl } from "nitro-blocks/segmented-control";
import { Switch } from "nitro-blocks/switch";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { launch } from "../launch";
import { CONTROL_BAR_CLEARANCE } from "../shell/ControlBar";
import { DemoIntro } from "../shell/DemoIntro";
import { DemoSection } from "../shell/DemoSection";
import { defineStrings, format, useStrings } from "../i18n";

const strings = defineStrings({
  en: {
    example: "Example",
    note: "A list of invoices. Sort by a header, select rows, scroll sideways. Narrow screens and the Cards option show stacked cards.",
    controller: "Controller",
    controllerNote: "Touch and the agent press rows and run row actions the same way; the last one shows here.",
    datasetLabel: "Data",
    invoices: "Invoices",
    large: "10,000 rows",
    infinite: "Infinite",
    states: "States",
    densityLabel: "Density",
    compact: "Compact",
    standard: "Standard",
    comfortable: "Comfortable",
    presentationLabel: "Presentation",
    auto: "Auto",
    table: "Table",
    cards: "Cards",
    sticky: "Sticky first column",
    customer: "Customer",
    number: "Invoice",
    amount: "Amount",
    status: "Status",
    due: "Due",
    country: "Country",
    paid: "Paid",
    open: "Open",
    overdue: "Overdue",
    sortedAscending: "Sorted ascending",
    sortedDescending: "Sorted descending",
    sortHint: "Sorts the table",
    sortedBy: "Sorted by {column}, {direction}",
    ascending: "ascending",
    descending: "descending",
    unsorted: "Sorting removed from {column}",
    selectRow: "Select {row}",
    selectAll: "Select all rows",
    someSelected: "Some selected",
    rowPosition: "Row {position} of {total}",
    loading: "Loading invoices",
    emptyTitle: "No invoices",
    emptyDescription: "Invoices you send appear here.",
    errorTitle: "Invoices could not load",
    errorDescription: "Check the connection and try again.",
    retry: "Try again",
    page: "Page {page} of {pages}",
    previousPage: "Previous page",
    nextPage: "Next page",
    rowActions: "Actions for {row}",
    cancel: "Cancel",
    remind: "Send reminder",
    duplicate: "Duplicate",
    remove: "Delete",
    tableLabel: "Invoices table",
    event: "Last event: {event}",
    none: "none",
    selected: "{count} selected",
    stateLabel: "State",
    stateEmpty: "Empty",
    stateLoading: "Loading",
    stateError: "Error",
  },
});

type Invoice = {
  id: string;
  number: string;
  customer: string;
  amount: number;
  status: "paid" | "open" | "overdue";
  due: Date;
  country: string;
};

const customers = ["Acme", "Globex", "Initech", "Umbrella", "Hooli", "Stark", "Wayne", "Wonka", "Tyrell", "Cyberdyne", "Soylent", "Aperture"];
const countries = ["DE", "BR", "FR", "US", "PT", "AT", "CH", "NL"];
const statuses = ["paid", "open", "overdue"] as const;

/** Deterministic rows, so screenshots and the harness see the same table. */
function makeInvoices(count: number, offset = 0): Invoice[] {
  const rows: Invoice[] = [];
  for (let index = offset; index < offset + count; index += 1) {
    const seed = (index * 9301 + 49297) % 233280;
    rows.push({
      id: `inv-${index + 1}`,
      number: `INV-${String(index + 1).padStart(5, "0")}`,
      customer: `${customers[index % customers.length]} ${Math.floor(index / customers.length) + 1}`,
      amount: Math.round((seed / 233280) * 980_000) / 100 + 20,
      status: statuses[seed % 3] ?? "open",
      due: new Date(Date.UTC(2026, (index * 7) % 12, 1 + (index % 28))),
      country: countries[index % countries.length] ?? "DE",
    });
  }
  return rows;
}

const invoices = makeInvoices(48);
const largeSet = makeInvoices(10_000);

type Dataset = "invoices" | "large" | "infinite" | "states";
type StateDemo = "empty" | "loading" | "error";

export default function DataTableDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  // `-exampleScreen loading` opens the placeholder rows for a screenshot.
  const shot = launch.screen === "loading" || launch.screen === "empty" || launch.screen === "error" ? launch.screen : null;
  const [dataset, setDataset] = useState<Dataset>(shot ? "states" : "invoices");
  const [stateDemo, setStateDemo] = useState<StateDemo>(shot ?? "empty");
  const [density, setDensity] = useState<DataTableDensity>("standard");
  const [presentation, setPresentation] = useState<DataTablePresentation>("auto");
  const [sticky, setSticky] = useState(true);
  const [sort, setSort] = useState<DataTableSort | null>({ column: "due", direction: "ascending" });
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [event, setEvent] = useState<string>(t.none);
  const [loaded, setLoaded] = useState(() => makeInvoices(40));
  const [loadingMore, setLoadingMore] = useState(false);
  const [api] = useState(dataTablePrimitive.createApi);

  const statusText = useCallback(
    (value: unknown) => (value === "paid" ? t.paid : value === "overdue" ? t.overdue : t.open),
    [t],
  );
  const columns = useMemo<DataTableColumn<Invoice>[]>(
    () => [
      { key: "customer", header: t.customer, minWidth: 140, sortable: true },
      { key: "number", header: t.number, width: 112, sortable: true },
      { key: "amount", header: t.amount, minWidth: 112, sortable: true, format: { style: "currency", currency: "EUR" } },
      { key: "status", header: t.status, width: 100, sortable: true, format: statusText },
      {
        key: "due",
        header: t.due,
        width: 112,
        sortable: true,
        format: (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : ""),
      },
      { key: "country", header: t.country, width: 88, align: "center" },
    ],
    [t, statusText],
  );
  const labels = useMemo<DataTableLabels>(
    () => ({
      sortedAscending: t.sortedAscending,
      sortedDescending: t.sortedDescending,
      sortHint: t.sortHint,
      sortAnnouncement: (column, direction) =>
        direction
          ? format(t.sortedBy, { column, direction: direction === "ascending" ? t.ascending : t.descending })
          : format(t.unsorted, { column }),
      selectRow: (row) => format(t.selectRow, { row }),
      selectAll: t.selectAll,
      someSelected: t.someSelected,
      rowPosition: (position, total) => format(t.rowPosition, { position, total }),
      loading: t.loading,
      emptyTitle: t.emptyTitle,
      emptyDescription: t.emptyDescription,
      errorTitle: t.errorTitle,
      errorDescription: t.errorDescription,
      retry: t.retry,
      page: (page, pages) => format(t.page, { page, pages }),
      previousPage: t.previousPage,
      nextPage: t.nextPage,
      rowActions: (row) => format(t.rowActions, { row }),
      cancel: t.cancel,
    }),
    [t],
  );
  const rowActions = useCallback(
    (row: Invoice): DataTableRowAction[] => [
      ...(row.status === "paid" ? [] : [{ key: "remind", label: t.remind, icon: "bell" }]),
      { key: "duplicate", label: t.duplicate, icon: "plus.square.on.square" },
      { key: "delete", label: t.remove, icon: "trash", destructive: true },
    ],
    [t],
  );

  const loadMore = useCallback(() => {
    if (loadingMore || loaded.length >= 400) return;
    setLoadingMore(true);
    setTimeout(() => {
      setLoaded((rows) => [...rows, ...makeInvoices(40, rows.length)]);
      setLoadingMore(false);
    }, 700);
  }, [loadingMore, loaded.length]);

  const rows =
    dataset === "invoices" ? invoices : dataset === "large" ? largeSet : dataset === "infinite" ? loaded : stateDemo === "empty" ? [] : [];
  const status = dataset === "states" && stateDemo !== "empty" ? stateDemo : "ready";

  return (
    <View layout={{ flex: 1, paddingTop: insets.top + tokens.spacing.lg }} style={{ background: tokens.colors.background }}>
      {/* A screenshot route keeps the table, so the placeholder rows fill the screen. */}
      {shot ? null : <View layout={{ gap: tokens.spacing.xxxl, paddingHorizontal: tokens.spacing.gutter, paddingBottom: tokens.spacing.md }}>
        {/* The state placeholders need the room the intro would take. */}
        {dataset === "states" ? null : <DemoIntro />}
        <DemoSection title={t.example} description={t.note}>
          <SegmentedControl.Root
            label={t.datasetLabel}
            value={dataset}
            onValueChange={(value) => {
              setDataset(value as Dataset);
              setSelected([]);
            }}
          >
            <SegmentedControl.Segment value="invoices" label={t.invoices} />
            <SegmentedControl.Segment value="large" label={t.large} />
            <SegmentedControl.Segment value="infinite" label={t.infinite} />
            <SegmentedControl.Segment value="states" label={t.states} />
          </SegmentedControl.Root>
          {dataset === "states" ? (
            <SegmentedControl.Root label={t.stateLabel} value={stateDemo} onValueChange={(value) => setStateDemo(value as StateDemo)}>
              <SegmentedControl.Segment value="empty" label={t.stateEmpty} />
              <SegmentedControl.Segment value="loading" label={t.stateLoading} />
              <SegmentedControl.Segment value="error" label={t.stateError} />
            </SegmentedControl.Root>
          ) : (
            <SegmentedControl.Root label={t.densityLabel} value={density} onValueChange={(value) => setDensity(value as DataTableDensity)}>
              <SegmentedControl.Segment value="compact" label={t.compact} />
              <SegmentedControl.Segment value="standard" label={t.standard} />
              <SegmentedControl.Segment value="comfortable" label={t.comfortable} />
            </SegmentedControl.Root>
          )}
          <SegmentedControl.Root
            label={t.presentationLabel}
            value={presentation}
            onValueChange={(value) => setPresentation(value as DataTablePresentation)}
          >
            <SegmentedControl.Segment value="auto" label={t.auto} />
            <SegmentedControl.Segment value="table" label={t.table} />
            <SegmentedControl.Segment value="cards" label={t.cards} />
          </SegmentedControl.Root>
          <Switch.Root label={t.sticky} value={sticky} onValueChange={setSticky} />
        </DemoSection>
      </View>}
      <DataTable.Root
        label={t.tableLabel}
        labels={labels}
        api={api}
        agentId="invoices"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        rowLabel={(row) => `${row.customer}, ${row.number}`}
        density={density}
        variant={density === "compact" ? "striped" : "plain"}
        presentation={presentation}
        stickyFirstColumn={sticky}
        sort={sort}
        onSortChange={(next) => setSort(next)}
        selectionMode="multiple"
        selectedKeys={selected}
        onSelectionChange={(keys) => setSelected(keys)}
        pageSize={dataset === "invoices" ? 12 : undefined}
        status={status}
        onRetry={() => setStateDemo("loading")}
        onEndReached={dataset === "infinite" ? loadMore : undefined}
        hasMore={dataset === "infinite" && loaded.length < 400}
        loadingMore={dataset === "infinite" && loadingMore}
        rowActions={rowActions}
        onRowAction={(row, action, details) => setEvent(`${action} ${row.number} · ${details.source}`)}
        onRowPress={(row, details) => setEvent(`${row.number} · ${details.source}`)}
        layout={{ flex: 1 }}
      />
      {shot || dataset === "states" ? null : <View
        layout={{
          paddingHorizontal: tokens.spacing.gutter,
          paddingTop: tokens.spacing.md,
          paddingBottom: insets.bottom + CONTROL_BAR_CLEARANCE,
        }}
      >
        <DemoSection title={t.controller} description={t.controllerNote}>
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
            {format(t.selected, { count: selected.length })} · {format(t.event, { event })}
          </Text>
        </DemoSection>
      </View>}
    </View>
  );
}
