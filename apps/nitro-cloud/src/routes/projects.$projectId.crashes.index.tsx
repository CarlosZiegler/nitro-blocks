import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertIcon, CheckIcon, CrashIcon, HealthIcon, LaunchIcon, SearchIcon, UpdateIcon } from "../components/icons.tsx";
import { Pagination, SearchField, SortHeader, TableToolbar, useTableView } from "../components/table.tsx";
import {
  Badge,
  BarList,
  Card,
  DataTable,
  Empty,
  Hash,
  integer,
  Kpi,
  Metrics,
  PageHead,
  Platform,
  share,
  Tick,
  Time,
} from "../components/ui.tsx";
import type { CrashBreakdownRow, CrashFreeCounts } from "nitro-blocks-cloud-contract";
import { crashGroupParam, crashKindLabel } from "../lib/crash.ts";
import { loadCrashes } from "../server/fns.ts";

export const Route = createFileRoute("/projects/$projectId/crashes/")({
  loader: ({ params }) => loadCrashes({ data: { projectId: params.projectId } }),
  component: Crashes,
});

const copy = {
  title: "Crashes",
  description:
    "Native crashes (MetricKit on iOS, ApplicationExitInfo on Android), JavaScript errors and ANRs reported by nitro-blocks-observe, attributed to the store build and the OTA update that crashed. JavaScript frames are resolved with the source map nitro-ship uploads for each bundle.",
  kpis: "Crash health, last 14 days",
  window: "Last 14 days",
  sessions: {
    title: "Crash-free sessions",
    context: "Sessions without a fatal crash",
    crashed: (count: number) => `${integer.format(count)} crashed`,
    total: (count: number) => `${integer.format(count)} sessions`,
    none: "No session reported",
  },
  users: {
    title: "Crash-free users",
    context: "Installs without a fatal crash",
    crashed: (count: number) => `${integer.format(count)} affected`,
    total: (count: number) => `${integer.format(count)} installs`,
    none: "No install reported",
  },
  fatal: {
    title: "Fatal crashes",
    context: "Native crashes, JS fatal errors and ANRs",
    groups: (count: number) => `${integer.format(count)} ${count === 1 ? "group" : "groups"}`,
    none: "No fatal crash",
  },
  nonFatal: {
    title: "Errors and exits",
    context: "JS errors, hangs, resource exceptions, low-memory exits",
    none: "None reported",
    groups: (count: number) => `${integer.format(count)} ${count === 1 ? "group" : "groups"}`,
  },
  versions: {
    title: "By app version",
    description: "Crash-free sessions and users per store build",
    label: "Crash-free by app version",
    columns: { version: "App version", sessions: "Sessions", sessionsFree: "Crash-free sessions", usersFree: "Crash-free users" },
  },
  updates: {
    title: "By OTA update",
    description: "Crash-free sessions and users per bundle that ran",
    label: "Crash-free by OTA update",
    embedded: "Embedded bundle",
    unknown: "Unknown bundle",
    columns: { update: "Bundle", sessions: "Sessions", sessionsFree: "Crash-free sessions", usersFree: "Crash-free users" },
  },
  noSessions: {
    title: "No sessions yet",
    body: "Enable nitro-blocks-observe in a release build. Each launch reports the build and bundle it ran; crashes arrive on the next launch.",
  },
  groups: {
    title: "Top crash groups",
    description: "Grouped by crash class, exception type and the top in-app frames, last 14 days",
    label: "Crash groups",
    search: "Search crash groups",
    placeholder: "Search exception, frame, message",
    emptyTitle: "No crash reported",
    empty: "Crashes and JavaScript errors from the last 14 days show up here, grouped by their top frames.",
    noResults: "No crash group matches the search.",
    columns: { issue: "Issue", kind: "Kind", events: "Events", users: "Installs", app: "App", last: "Last seen" },
  },
  devices: {
    title: "Affected devices",
    description: "Crashes by device model, OS version and kind, last 14 days",
    model: "By device model",
    os: "By OS version",
    kind: "By kind",
    empty: "No crash reported in this period.",
  },
} as const;

function crashFreeShare(crashed: number, total: number) {
  return total ? share(1 - crashed / total, 2) : "—";
}

function breakdownItems(rows: CrashBreakdownRow[], total: number) {
  return rows.map((row) => ({
    key: `${row.platform}-${row.value}`,
    label: (
      <>
        <Platform value={row.platform} /> {row.value}
      </>
    ),
    value: row.events,
    display: `${integer.format(row.events)} · ${share(row.events / Math.max(1, total))}`,
    sub: `${integer.format(row.users)} ${row.users === 1 ? "install" : "installs"}`,
  }));
}

function CrashFreeCells({ row }: { row: CrashFreeCounts }) {
  return (
    <>
      <td className="num tabular">{integer.format(row.sessions)}</td>
      <td className="num tabular" data-tone={row.crashed_sessions ? "bad" : undefined}>
        {crashFreeShare(row.crashed_sessions, row.sessions)}
      </td>
      <td className="num tabular" data-tone={row.crashed_users ? "bad" : undefined}>
        {crashFreeShare(row.crashed_users, row.users)}
      </td>
    </>
  );
}

function Crashes() {
  const { projectId } = Route.useParams();
  const { free, groups, breakdowns } = Route.useLoaderData();
  const { totals } = free;
  const fatalGroups = groups.filter((group) => group.fatal).length;
  const nonFatal = totals.crashes - totals.fatal_crashes;
  // Counted per crash, not per group: a group mixes caught and fatal errors of the same code.
  const byKind = Object.entries(
    breakdowns.kinds.reduce<Record<string, number>>((all, row) => ({ ...all, [row.value]: (all[row.value] ?? 0) + row.events }), {}),
  ).sort((a, b) => b[1] - a[1]);
  const view = useTableView(groups, {
    text: (group) => [group.exception_type, group.culprit, group.message, group.kind, group.bundle_id].filter(Boolean).join(" "),
    sorts: {
      events: (group) => group.events,
      users: (group) => group.users,
      last: (group) => group.last_seen_at,
    },
    initialSort: { key: "events", direction: "desc" },
  });

  return (
    <div className="page">
      <PageHead title={copy.title} description={copy.description} />

      <Metrics label={copy.kpis}>
        <Kpi
          icon={<CheckIcon />}
          title={copy.sessions.title}
          context={copy.sessions.context}
          value={crashFreeShare(totals.crashed_sessions, totals.sessions)}
          tone={totals.sessions && totals.crashed_sessions / totals.sessions > 0.005 ? "bad" : undefined}
          footer={
            totals.sessions ? (
              <>
                <Tick tone={totals.crashed_sessions ? "bad" : "ok"}>{copy.sessions.crashed(totals.crashed_sessions)}</Tick>
                <Tick tone="muted">{copy.sessions.total(totals.sessions)}</Tick>
              </>
            ) : (
              <span>{copy.sessions.none}</span>
            )
          }
        />
        <Kpi
          icon={<HealthIcon />}
          title={copy.users.title}
          context={copy.users.context}
          value={crashFreeShare(totals.crashed_users, totals.users)}
          tone={totals.users && totals.crashed_users / totals.users > 0.01 ? "bad" : undefined}
          footer={
            totals.users ? (
              <>
                <Tick tone={totals.crashed_users ? "bad" : "ok"}>{copy.users.crashed(totals.crashed_users)}</Tick>
                <Tick tone="muted">{copy.users.total(totals.users)}</Tick>
              </>
            ) : (
              <span>{copy.users.none}</span>
            )
          }
        />
        <Kpi
          icon={<CrashIcon />}
          title={copy.fatal.title}
          context={copy.fatal.context}
          value={integer.format(totals.fatal_crashes)}
          tone={totals.fatal_crashes ? "bad" : undefined}
          footer={
            totals.fatal_crashes ? (
              <Tick tone="bad">{copy.fatal.groups(fatalGroups)}</Tick>
            ) : (
              <Tick tone="ok">{copy.fatal.none}</Tick>
            )
          }
        />
        <Kpi
          icon={<AlertIcon />}
          title={copy.nonFatal.title}
          context={copy.nonFatal.context}
          value={integer.format(nonFatal)}
          footer={
            nonFatal ? (
              <Tick tone="warn">{copy.nonFatal.groups(groups.length - fatalGroups)}</Tick>
            ) : (
              <Tick tone="muted">{copy.nonFatal.none}</Tick>
            )
          }
        />
      </Metrics>

      <div className="layout">
        <Card className="span-6" title={copy.versions.title} description={copy.versions.description} aside={<span className="muted">{copy.window}</span>} flush>
          {free.versions.length === 0 ? (
            <Empty icon={<LaunchIcon />} title={copy.noSessions.title}>
              {copy.noSessions.body}
            </Empty>
          ) : (
            <DataTable
              label={copy.versions.label}
              short
              head={
                <tr>
                  <th>{copy.versions.columns.version}</th>
                  <th className="num">{copy.versions.columns.sessions}</th>
                  <th className="num">{copy.versions.columns.sessionsFree}</th>
                  <th className="num">{copy.versions.columns.usersFree}</th>
                </tr>
              }
            >
              {free.versions.map((row) => (
                <tr key={`${row.platform}-${row.app_version}-${row.build_number}`}>
                  <td>
                    <Platform value={row.platform} /> {row.app_version} ({row.build_number})
                  </td>
                  <CrashFreeCells row={row} />
                </tr>
              ))}
            </DataTable>
          )}
        </Card>
        <Card className="span-6" title={copy.updates.title} description={copy.updates.description} aside={<span className="muted">{copy.window}</span>} flush>
          {free.updates.length === 0 ? (
            <Empty icon={<UpdateIcon />} title={copy.noSessions.title}>
              {copy.noSessions.body}
            </Empty>
          ) : (
            <DataTable
              label={copy.updates.label}
              short
              head={
                <tr>
                  <th>{copy.updates.columns.update}</th>
                  <th className="num">{copy.updates.columns.sessions}</th>
                  <th className="num">{copy.updates.columns.sessionsFree}</th>
                  <th className="num">{copy.updates.columns.usersFree}</th>
                </tr>
              }
            >
              {free.updates.map((row) => (
                <tr key={`${row.platform}-${row.update_key}`}>
                  <td>
                    <Platform value={row.platform} />{" "}
                    {row.update_key.length === 36 ? (
                      <Link to="/projects/$projectId/updates/$updateId" params={{ projectId, updateId: row.update_key }}>
                        {row.channel ? `${row.channel} #${row.sequence}` : <Hash value={row.update_key} length={8} />}
                      </Link>
                    ) : (
                      <span className="muted">{row.update_key === "embedded" ? copy.updates.embedded : copy.updates.unknown}</span>
                    )}
                  </td>
                  <CrashFreeCells row={row} />
                </tr>
              ))}
            </DataTable>
          )}
        </Card>

        <Card className="span-12" title={copy.groups.title} description={copy.groups.description} flush>
          <TableToolbar>
            <SearchField label={copy.groups.search} placeholder={copy.groups.placeholder} value={view.query} onChange={view.setQuery} />
          </TableToolbar>
          {groups.length === 0 ? (
            <Empty icon={<CrashIcon />} title={copy.groups.emptyTitle}>
              {copy.groups.empty}
            </Empty>
          ) : view.total === 0 ? (
            <Empty icon={<SearchIcon />}>{copy.groups.noResults}</Empty>
          ) : (
            <DataTable
              label={copy.groups.label}
              head={
                <tr>
                  <th>{copy.groups.columns.issue}</th>
                  <th>{copy.groups.columns.kind}</th>
                  <SortHeader view={view} column="events" num>
                    {copy.groups.columns.events}
                  </SortHeader>
                  <SortHeader view={view} column="users" num>
                    {copy.groups.columns.users}
                  </SortHeader>
                  <th>{copy.groups.columns.app}</th>
                  <SortHeader view={view} column="last">
                    {copy.groups.columns.last}
                  </SortHeader>
                </tr>
              }
            >
              {view.rows.map((group) => (
                <tr key={`${group.app_id}-${group.id}`}>
                  <td>
                    <Link
                      data-row-link
                      to="/projects/$projectId/crashes/$groupId"
                      params={{ projectId, groupId: crashGroupParam(group.app_id, group.id) }}
                    >
                      <strong>{group.exception_type ?? crashKindLabel(group.kind)}</strong>
                    </Link>
                    <span className="cell-sub mono">{group.culprit ?? group.message ?? "—"}</span>
                  </td>
                  <td>
                    <Badge value={group.kind} tone={group.fatal ? "bad" : "warn"} label={crashKindLabel(group.kind)} />
                  </td>
                  <td className="num tabular">{integer.format(group.events)}</td>
                  <td className="num tabular">{integer.format(group.users)}</td>
                  <td>
                    <Platform value={group.platform} /> <code>{group.bundle_id}</code>
                  </td>
                  <td>
                    <Time value={group.last_seen_at} />
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
          <Pagination view={view} label={copy.groups.label} />
        </Card>

        <Card className="span-12" title={copy.devices.title} description={copy.devices.description} flush>
          {totals.crashes === 0 ? (
            <Empty icon={<LaunchIcon />}>{copy.devices.empty}</Empty>
          ) : (
            <div className="breakdowns">
              <section>
                <h3>{copy.devices.model}</h3>
                <BarList label={copy.devices.model} color="var(--viz-bad)" items={breakdownItems(breakdowns.models, totals.crashes)} />
              </section>
              <section>
                <h3>{copy.devices.os}</h3>
                <BarList label={copy.devices.os} color="var(--viz-2)" items={breakdownItems(breakdowns.os, totals.crashes)} />
              </section>
              <section>
                <h3>{copy.devices.kind}</h3>
                <BarList
                  label={copy.devices.kind}
                  color="var(--viz-3)"
                  items={byKind.map(([kind, events]) => ({
                    key: kind,
                    label: crashKindLabel(kind),
                    value: events,
                    display: `${integer.format(events)} · ${share(events / Math.max(1, totals.crashes))}`,
                  }))}
                />
              </section>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
