import { useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckIcon, HealthIcon, LaunchIcon, RollbackIcon, SearchIcon } from "../components/icons.tsx";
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
  PeriodSelect,
  Platform,
  platformName,
  share,
  Tick,
  Time,
} from "../components/ui.tsx";
import { type Period, periodLabel } from "../lib/period.ts";
import { TimeSeriesChart } from "../components/viz.tsx";
import { loadHealth } from "../server/fns.ts";

export const Route = createFileRoute("/projects/$projectId/health")({
  loader: ({ params }) => loadHealth({ data: { projectId: params.projectId } }),
  component: Health,
});

const copy = {
  title: "Launch health",
  description:
    "Recorded by nitro-blocks-observe in the native host before JavaScript starts, so a bundle that never boots is still attributed to the update that failed. Crashes after the first screen are on the Crashes page.",
  period: "Launch health period",
  periodNote: "Device detail is kept 14 days",
  kpis: (period: string) => `Launch health, ${period.toLowerCase()}`,
  devices: {
    title: "Active devices",
    context: (period: string) => `Newest launch in the ${period.toLowerCase()}`,
    platform: (platform: string, count: number) => `${platform} ${integer.format(count)}`,
    none: "No device reported",
  },
  sessions: {
    title: "Launch-failure-free sessions",
    context: "Sessions whose bundle evaluated and mounted",
    failed: (count: number) => `${integer.format(count)} failed`,
    total: (count: number) => `${integer.format(count)} sessions`,
    none: "No session reported",
  },
  users: {
    title: "Launch-failure-free users",
    context: "Installs without a failed launch",
    failed: (count: number) => `${integer.format(count)} affected`,
    total: (count: number) => `${integer.format(count)} installs`,
    none: "No install reported",
  },
  rollbacks: {
    title: "Rollbacks",
    context: "Installs that quarantined an update",
    none: "No rollback",
    events: (count: number) => `${integer.format(count)} rollback ${count === 1 ? "event" : "events"}`,
  },
  failedChart: {
    title: "Failed launches",
    description: "Share of launches whose bundle did not evaluate or mount, per UTC day",
    period: "Failed launch chart period",
    series: "Failed launches",
    caption: "Failed launches as a share of all launches, per day",
    empty: "No launch reported in this period. Enable nitro-blocks-observe in a release build.",
    failed: (count: number) => `${integer.format(count)} failed`,
    launched: (count: number) => `${integer.format(count)} launches`,
    footer: "UTC days; today so far. Daily counts are kept 90 days",
  },
  versions: {
    title: "Health by app version",
    description: (period: string) => `Sessions and installs per store build, ${period.toLowerCase()}`,
    label: "Launch health by app version",
    emptyTitle: "No sessions yet",
    empty: "Enable nitro-blocks-observe in a release build; each launch then reports the version it ran.",
    columns: {
      version: "App version",
      sessions: "Sessions",
      sessionsFree: "Failure-free sessions",
      installs: "Installs",
      installsFree: "Failure-free users",
    },
  },
  breakdown: {
    title: "Active devices",
    description: (period: string) => `Installs by the code and OS of their newest launch, ${period.toLowerCase()}`,
    version: "By app version",
    runtime: "By runtime fingerprint",
    os: "By OS version",
    empty: "No device reported in this period.",
  },
  reasons: {
    title: "Failures by reason",
    description: "Failure events, last 14 days",
    label: "Failure events by reason",
    emptyTitle: "All clear",
    empty: "No failed launch, rollback, fallback or rejected update in 14 days.",
    installs: (count: number) => `${integer.format(count)} ${count === 1 ? "install" : "installs"}`,
    labels: {
      "launch-failed": "Bundle failed to start",
      "attempt-limit": "Too many unconfirmed launches",
      network: "Network",
      http: "HTTP error",
      storage: "Storage",
    } as Record<string, string>,
  },
  failures: {
    title: "Failures and rollbacks",
    description: (count: number) => `${count} newest events${count === 100 ? " (first 100)" : ""}`,
    label: "Failure events",
    search: "Search failure events",
    placeholder: "Search reason, update, version",
    emptyTitle: "No failure reported",
    empty: "Failed launches, rollbacks, fallbacks and rejected updates from the last 14 days show up here.",
    noResults: "No failure event matches the search.",
    columns: {
      when: "When",
      event: "Event",
      reason: "Reason",
      update: "Update",
      session: "Session ran",
      app: "App",
      received: "Received",
    },
  },
  recent: {
    title: "Recent sessions",
    description: "A pseudonymous install and the code each launch ran",
    label: "Recent sessions",
    search: "Search sessions",
    placeholder: "Search install, version or OS",
    emptyTitle: "No sessions yet",
    empty: "Enable nitro-blocks-observe in a release build; each launch then reports the bundle it ran.",
    noResults: "No session matches the search.",
    ota: "OTA",
    unconfirmed: "Unconfirmed",
    started: "Started",
    columns: {
      started: "Started",
      install: "Install",
      bundle: "Bundle",
      outcome: "Outcome",
      app: "App",
      os: "OS",
      channel: "Channel",
    },
  },
} as const;

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const devicePeriods = [7, 14] as const;
type DevicePeriod = (typeof devicePeriods)[number];

function UpdateLink({ projectId, value }: { projectId: string; value: string | null }) {
  if (!value) return <span className="muted">—</span>;
  if (value.length !== 36) return <span>{value}</span>;
  return (
    <Link to="/projects/$projectId/updates/$updateId" params={{ projectId, updateId: value }}>
      <Hash value={value} length={8} />
    </Link>
  );
}

function Health() {
  const { projectId } = Route.useParams();
  const data = Route.useLoaderData();
  const { failures, sessions, reasons } = data;
  const [period, setPeriod] = useState<DevicePeriod>(7);
  const [chartPeriod, setChartPeriod] = useState<Period>(30);
  const label = periodLabel(period);
  const health = data.health[period].versions;
  const devices = data.devices[period];
  // Project totals: an install that ran two versions in the window counts once.
  const {
    sessions: sessionCount,
    failed_sessions: failedSessions,
    installs: installCount,
    failed_installs: failedInstalls,
  } = data.health[period].totals;
  const rollbackInstalls = data.rollbacks.installs;
  const chartDays = data.launches.slice(-chartPeriod);
  const failedRows = chartDays.map((day) => ({
    day: day.day,
    failed: day.launches > 0 ? (day.failures / day.launches) * 100 : null,
  }));
  const maxReason = Math.max(1, ...reasons.map((row) => row.events));
  const byPlatform = (platform: string) => sum(devices.byVersion.filter((row) => row.platform === platform).map((row) => row.installs));
  const breakdownItems = (rows: typeof devices.byVersion, format?: (value: string) => ReactNode) =>
    rows.slice(0, 6).map((row) => ({
      key: `${row.platform}-${row.value}`,
      label: (
        <>
          <Platform value={row.platform} /> {format ? format(row.value) : row.value}
        </>
      ),
      value: row.installs,
      display: `${integer.format(row.installs)} · ${share(row.installs / devices.total)}`,
    }));

  const failureView = useTableView(failures, {
    text: (row) =>
      [row.type, row.detail, row.update_key, row.session_update, row.platform, row.app_version, row.build_number]
        .filter(Boolean)
        .join(" "),
    sorts: {
      when: (row) => row.occurred_at,
      event: (row) => row.type,
      received: (row) => row.received_at,
    },
    initialSort: { key: "when", direction: "desc" },
  });
  const sessionView = useTableView(sessions, {
    text: (session) =>
      [
        session.install,
        session.bundle_source,
        session.update_id,
        session.platform,
        session.app_version,
        session.build_number,
        session.os_version,
        session.channel,
      ]
        .filter(Boolean)
        .join(" "),
    sorts: {
      started: (session) => session.started_at,
      outcome: (session) => (session.failed ? 0 : session.confirmed ? 2 : 1),
      channel: (session) => session.channel,
    },
    initialSort: { key: "started", direction: "desc" },
  });

  return (
    <div className="page">
      <PageHead
        title={copy.title}
        description={copy.description}
        actions={
          <PeriodSelect
            label={copy.period}
            value={period}
            onChange={(value) => setPeriod(value === 14 ? 14 : 7)}
            options={devicePeriods}
          />
        }
      />

      <Metrics label={copy.kpis(label)}>
        <Kpi
          icon={<LaunchIcon />}
          title={copy.devices.title}
          context={copy.devices.context(label)}
          value={integer.format(devices.total)}
          footer={
            devices.total ? (
              (["ios", "android"] as const)
                .filter((platform) => byPlatform(platform))
                .map((platform) => (
                  <Tick key={platform} tone={platform === "ios" ? "info" : "ok"}>
                    {copy.devices.platform(platformName(platform), byPlatform(platform))}
                  </Tick>
                ))
            ) : (
              <span>{copy.devices.none}</span>
            )
          }
        />
        <Kpi
          icon={<CheckIcon />}
          title={copy.sessions.title}
          context={copy.sessions.context}
          value={sessionCount ? share(1 - failedSessions / sessionCount, 2) : "—"}
          tone={sessionCount && failedSessions / sessionCount > 0.01 ? "bad" : undefined}
          footer={
            sessionCount ? (
              <>
                <Tick tone={failedSessions ? "bad" : "ok"}>{copy.sessions.failed(failedSessions)}</Tick>
                <Tick tone="muted">{copy.sessions.total(sessionCount)}</Tick>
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
          value={installCount ? share(1 - failedInstalls / installCount, 2) : "—"}
          tone={installCount && failedInstalls / installCount > 0.01 ? "bad" : undefined}
          footer={
            installCount ? (
              <>
                <Tick tone={failedInstalls ? "bad" : "ok"}>{copy.users.failed(failedInstalls)}</Tick>
                <Tick tone="muted">{copy.users.total(installCount)}</Tick>
              </>
            ) : (
              <span>{copy.users.none}</span>
            )
          }
        />
        <Kpi
          icon={<RollbackIcon />}
          title={copy.rollbacks.title}
          context={`${copy.rollbacks.context}, ${copy.reasons.description.split(", ")[1]}`}
          value={integer.format(rollbackInstalls)}
          tone={rollbackInstalls ? "bad" : undefined}
          footer={
            rollbackInstalls ? (
              <Tick tone="bad">{copy.rollbacks.events(data.rollbacks.events)}</Tick>
            ) : (
              <Tick tone="ok">{copy.rollbacks.none}</Tick>
            )
          }
        />
      </Metrics>

      <div className="layout">
        <Card
          className="span-7"
          title={copy.failedChart.title}
          description={`${copy.failedChart.description}, ${periodLabel(chartPeriod).toLowerCase()}`}
          aside={<PeriodSelect label={copy.failedChart.period} value={chartPeriod} onChange={setChartPeriod} />}
          footer={
            <>
              <Tick tone="bad">{copy.failedChart.failed(sum(chartDays.map((day) => day.failures)))}</Tick>
              <Tick tone="muted">{copy.failedChart.launched(sum(chartDays.map((day) => day.launches)))}</Tick>
              <span className="spacer">{copy.failedChart.footer}</span>
            </>
          }
        >
          <TimeSeriesChart
            rows={failedRows}
            series={[{ key: "failed", label: copy.failedChart.series, color: "var(--viz-bad)" }]}
            caption={copy.failedChart.caption}
            empty={copy.failedChart.empty}
            format={(value) => `${value.toFixed(2)}%`}
            tickFormat={(value) => `${value.toFixed(1)}%`}
            height={300}
          />
        </Card>
        <Card className="span-5" title={copy.reasons.title} description={copy.reasons.description} flush>
          {reasons.length === 0 ? (
            <Empty
              icon={<HealthIcon />}
              title={sum(data.launches.map((day) => day.launches)) ? copy.reasons.emptyTitle : copy.versions.emptyTitle}
            >
              {sum(data.launches.map((day) => day.launches)) ? copy.reasons.empty : copy.versions.empty}
            </Empty>
          ) : (
            <ul className="reasons" aria-label={copy.reasons.label}>
              {reasons.map((row) => (
                <li key={`${row.type}-${row.detail}`}>
                  <div className="reason-head">
                    <Badge value={row.type} />
                    <span className="grow">{copy.reasons.labels[row.detail] ?? row.detail}</span>
                    <strong className="tabular">{row.events}</strong>
                  </div>
                  <div className="reason-bar" aria-hidden="true">
                    <span style={{ width: `${(row.events / maxReason) * 100}%` }} />
                  </div>
                  <span className="cell-sub">{copy.reasons.installs(row.installs)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          className="span-12"
          title={copy.versions.title}
          description={copy.versions.description(label)}
          aside={<span className="muted">{copy.periodNote}</span>}
          flush
        >
          {health.length === 0 ? (
            <Empty icon={<LaunchIcon />} title={copy.versions.emptyTitle}>
              {copy.versions.empty}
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
                  <th className="num">{copy.versions.columns.installs}</th>
                  <th className="num">{copy.versions.columns.installsFree}</th>
                </tr>
              }
            >
              {health.map((row) => (
                <tr key={`${row.platform}-${row.app_version}-${row.build_number}`}>
                  <td>
                    <Platform value={row.platform} /> {row.app_version} ({row.build_number})
                  </td>
                  <td className="num tabular">{integer.format(row.sessions)}</td>
                  <td className="num tabular" data-tone={row.failed_sessions ? "bad" : undefined}>
                    {share(1 - row.failed_sessions / row.sessions, 2)}
                  </td>
                  <td className="num tabular">{integer.format(row.installs)}</td>
                  <td className="num tabular" data-tone={row.failed_installs ? "bad" : undefined}>
                    {share(1 - row.failed_installs / row.installs, 2)}
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
        </Card>

        <Card className="span-12" title={copy.breakdown.title} description={copy.breakdown.description(label)} flush>
          {devices.total === 0 ? (
            <Empty icon={<LaunchIcon />}>{copy.breakdown.empty}</Empty>
          ) : (
            <div className="breakdowns">
              <section>
                <h3>{copy.breakdown.version}</h3>
                <BarList label={copy.breakdown.version} items={breakdownItems(devices.byVersion)} />
              </section>
              <section>
                <h3>{copy.breakdown.runtime}</h3>
                <BarList
                  label={copy.breakdown.runtime}
                  color="var(--viz-2)"
                  items={breakdownItems(devices.byRuntime, (value) => <Hash value={value === "?" ? null : value} length={10} />)}
                />
              </section>
              <section>
                <h3>{copy.breakdown.os}</h3>
                <BarList label={copy.breakdown.os} color="var(--viz-3)" items={breakdownItems(devices.byOs)} />
              </section>
            </div>
          )}
        </Card>

        <Card className="span-12" title={copy.failures.title} description={copy.failures.description(failures.length)} flush>
          <TableToolbar>
            <SearchField
              label={copy.failures.search}
              placeholder={copy.failures.placeholder}
              value={failureView.query}
              onChange={failureView.setQuery}
            />
          </TableToolbar>
          {failures.length === 0 ? (
            <Empty icon={<HealthIcon />} title={copy.failures.emptyTitle}>
              {copy.failures.empty}
            </Empty>
          ) : failureView.total === 0 ? (
            <Empty icon={<SearchIcon />}>{copy.failures.noResults}</Empty>
          ) : (
            <DataTable
              label={copy.failures.label}
              head={
                <tr>
                  <SortHeader view={failureView} column="when">
                    {copy.failures.columns.when}
                  </SortHeader>
                  <SortHeader view={failureView} column="event">
                    {copy.failures.columns.event}
                  </SortHeader>
                  <th>{copy.failures.columns.reason}</th>
                  <th>{copy.failures.columns.update}</th>
                  <th>{copy.failures.columns.session}</th>
                  <th>{copy.failures.columns.app}</th>
                  <SortHeader view={failureView} column="received">
                    {copy.failures.columns.received}
                  </SortHeader>
                </tr>
              }
            >
              {failureView.rows.map((row) => (
                <tr key={row.event_id}>
                  <td>
                    <Time value={row.occurred_at} />
                  </td>
                  <td>
                    <Badge value={row.type} />
                  </td>
                  <td className="mono">{row.detail ?? "—"}</td>
                  <td>
                    <UpdateLink projectId={projectId} value={row.update_key} />
                  </td>
                  <td>
                    {row.session_bundle === "ota" ? (
                      <UpdateLink projectId={projectId} value={row.session_update} />
                    ) : (
                      (row.session_bundle ?? "—")
                    )}
                  </td>
                  <td>
                    <Platform value={row.platform} /> {row.app_version} ({row.build_number})
                  </td>
                  <td>
                    <Time value={row.received_at} />
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
          <Pagination view={failureView} label={copy.failures.label} />
        </Card>

        <Card className="span-12" title={copy.recent.title} description={copy.recent.description} flush>
          <TableToolbar>
            <SearchField
              label={copy.recent.search}
              placeholder={copy.recent.placeholder}
              value={sessionView.query}
              onChange={sessionView.setQuery}
            />
          </TableToolbar>
          {sessions.length === 0 ? (
            <Empty icon={<LaunchIcon />} title={copy.recent.emptyTitle}>
              {copy.recent.empty}
            </Empty>
          ) : sessionView.total === 0 ? (
            <Empty icon={<SearchIcon />}>{copy.recent.noResults}</Empty>
          ) : (
            <DataTable
              label={copy.recent.label}
              head={
                <tr>
                  <SortHeader view={sessionView} column="started">
                    {copy.recent.columns.started}
                  </SortHeader>
                  <th>{copy.recent.columns.install}</th>
                  <th>{copy.recent.columns.bundle}</th>
                  <SortHeader view={sessionView} column="outcome">
                    {copy.recent.columns.outcome}
                  </SortHeader>
                  <th>{copy.recent.columns.app}</th>
                  <th>{copy.recent.columns.os}</th>
                  <SortHeader view={sessionView} column="channel">
                    {copy.recent.columns.channel}
                  </SortHeader>
                </tr>
              }
            >
              {sessionView.rows.map((session) => (
                <tr key={session.id}>
                  <td>
                    <Time value={session.started_at} />
                  </td>
                  <td>
                    <code>{session.install}</code>
                  </td>
                  <td>
                    {session.bundle_source === "ota" ? (
                      <>
                        {copy.recent.ota} <UpdateLink projectId={projectId} value={session.update_id} />
                      </>
                    ) : (
                      <span className="muted">{session.bundle_source}</span>
                    )}
                  </td>
                  <td>
                    {session.failed ? (
                      <Badge value="launch_failed" />
                    ) : session.confirmed ? (
                      <Badge value="confirmed" />
                    ) : (
                      <Badge
                        value="started"
                        tone="neutral"
                        label={session.bundle_source === "ota" ? copy.recent.unconfirmed : copy.recent.started}
                      />
                    )}
                  </td>
                  <td>
                    <Platform value={session.platform} /> {session.app_version} ({session.build_number})
                  </td>
                  <td>{session.os_version}</td>
                  <td>{session.channel ?? "—"}</td>
                </tr>
              ))}
            </DataTable>
          )}
          <Pagination view={sessionView} label={copy.recent.label} />
        </Card>
      </div>
    </div>
  );
}
