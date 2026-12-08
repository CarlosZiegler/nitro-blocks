import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { BuildIcon, CheckIcon, ClockIcon, SearchIcon, StoreIcon } from "../components/icons.tsx";
import { Pagination, SearchField, SortHeader, TableToolbar, useTableView } from "../components/table.tsx";
import {
  Badge,
  bytes,
  Card,
  DataTable,
  Duration,
  durationLabel,
  Empty,
  Hash,
  Kpi,
  Metrics,
  PageHead,
  PeriodSelect,
  Platform,
  platformName,
  Segmented,
  SelectField,
  share,
  statusLabel,
  Tick,
  Time,
} from "../components/ui.tsx";
import { type Period, periodLabel } from "../lib/period.ts";
import { DailyBars, TimeSeriesChart } from "../components/viz.tsx";
import { inWindow } from "../lib/days.ts";
import { sizeJumps, summarizeBuilds, summarizeLeadTimes, type BuildRun } from "../lib/stats.ts";
import { loadBuilds } from "../server/fns.ts";

interface Search {
  platform?: "ios" | "android";
  status?: string;
}

export const Route = createFileRoute("/projects/$projectId/builds/")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    platform: search.platform === "ios" || search.platform === "android" ? search.platform : undefined,
    status: typeof search.status === "string" ? search.status : undefined,
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps }) => loadBuilds({ data: { projectId: params.projectId, ...deps } }),
  component: Builds,
});

const copy = {
  title: "Builds",
  description: "Every nitro-ship build attempt, including builds that failed before producing an artifact.",
  platform: "Platform",
  allPlatforms: "All platforms",
  period: "Builds period",
  kpis: (period: string) => `Builds, ${period.toLowerCase()}`,
  succeeded: {
    title: "Success rate",
    context: (period: string) => `Finished builds, ${period.toLowerCase()}`,
    ok: (count: number) => `${count} succeeded`,
    failed: (count: number) => `${count} failed`,
    none: "No finished build in this period",
    note: "Canceled and running attempts are not counted",
  },
  buildTime: {
    title: (platform: string) => `Build time, ${platform}`,
    context: "p50 of successful builds, start to finish",
    p95: (time: string) => `p95 ${time}`,
    count: (count: number) => `${count} builds`,
    none: "No successful build in this period",
  },
  lead: {
    title: "Commit to testers",
    context: "p50, commit to the store's confirmation",
    p95: (time: string) => `p95 ${time}`,
    count: (count: number) => `${count} builds`,
    none: "No build reached testers in this period",
    unmeasured: "No commit time reported",
  },
  outcomes: {
    title: "Build outcomes",
    description: "Attempts per UTC day",
    caption: "Build attempts per day by outcome",
    empty: "No build matches in this period.",
    succeeded: "Succeeded",
    failed: "Failed",
  },
  times: {
    title: "Build time",
    description: "Each successful build, start to finish, in minutes",
    series: "Minutes",
  },
  size: {
    title: "Artifact size",
    description: "The .ipa, .aab or .apk each successful build produced, in MB",
    series: "Size",
    jumps: "Size changes of 10% or more",
    jump: (from: string, to: string, change: string) => `${from} → ${to} (${change})`,
    noJumps: "No artifact changed size by 10% or more against the build before it.",
  },
  trend: {
    caption: (label: string, platform: string) => `${label} per ${platform} build`,
    empty: (platform: string) => `No successful ${platform} build in this period.`,
  },
  table: {
    title: "Attempts",
    description: (count: number) => `${count} newest${count === 100 ? " (first 100)" : ""}`,
    label: "Build attempts",
    status: "Status",
    anyStatus: "All",
    search: "Search builds",
    placeholder: "Search version, commit, branch or error",
    emptyTitle: "No builds match",
    emptyFiltered: "Change the filters to see other builds.",
    empty: "Add a cloud block to nitro-ship.json; every build attempt then shows up here.",
    noResults: "No build matches the search.",
    command: "nitro-ship build --platform ios",
    localChanges: " with local changes",
    columns: {
      build: "Build",
      status: "Status",
      profile: "Profile",
      commit: "Commit",
      fingerprint: "Runtime fingerprint",
      started: "Started",
      duration: "Duration",
    },
  },
} as const;

const statusFilters = [undefined, "running", "succeeded", "failed"] as const;
const platformColor = { ios: "var(--viz-2)", android: "var(--viz-3)" } as const;
const MB = 1024 * 1024;
const seconds = (from: string, to: string | null) => (to ? Date.parse(to) - Date.parse(from) : null);
const signed = (change: number) => `${change > 0 ? "+" : ""}${Math.round(change * 100)}%`;

function PlatformTrend({
  runs,
  platform,
  value,
  format,
  tickFormat,
  label,
}: {
  runs: BuildRun[];
  platform: "ios" | "android";
  value: (run: BuildRun) => number | null;
  format: (value: number) => string;
  tickFormat: (value: number) => string;
  label: string;
}) {
  const rows = runs
    .filter((run) => run.platform === platform && run.status === "succeeded" && value(run) !== null)
    .map((run) => ({ day: run.started_at, value: value(run) }));
  return (
    <div className="trend-cell">
      <h3>
        <Platform value={platform} />
      </h3>
      <TimeSeriesChart
        rows={rows}
        series={[{ key: "value", label, color: platformColor[platform] }]}
        caption={copy.trend.caption(label, platformName(platform))}
        empty={copy.trend.empty(platformName(platform))}
        format={format}
        tickFormat={tickFormat}
        height={150}
      />
    </div>
  );
}

function Builds() {
  const { projectId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { builds, trend, statusCounts, leads, now } = Route.useLoaderData();
  const [period, setPeriod] = useState<Period>(30);
  const platforms = search.platform ? [search.platform] : (["ios", "android"] as const);
  const label = periodLabel(period);
  const summary = summarizeBuilds(trend.runs, { days: period, now });
  const lead = summarizeLeadTimes(leads, { days: period, platform: search.platform, now });
  const runs = trend.runs.filter((run) => inWindow(run.started_at, period, now));
  const jumps = sizeJumps(trend.runs).filter((jump) => inWindow(jump.started_at, period, now));
  const days = trend.days.slice(-period);
  const allCount = Object.values(statusCounts).reduce((total, count) => total + count, 0);
  const view = useTableView(builds, {
    text: (build) =>
      [build.version, build.build_number, build.profile, build.git_commit, build.git_branch, build.error_code, build.platform]
        .filter(Boolean)
        .join(" "),
    sorts: {
      build: (build) => Number(build.build_number) || null,
      status: (build) => build.status,
      started: (build) => build.started_at,
      duration: (build) => seconds(build.started_at, build.finished_at),
    },
    initialSort: { key: "started", direction: "desc" },
  });

  return (
    <div className="page">
      <PageHead
        title={copy.title}
        description={copy.description}
        actions={
          <>
            <SelectField
              label={copy.platform}
              value={search.platform ?? ""}
              onChange={(value) =>
                navigate({ search: { ...search, platform: value === "ios" || value === "android" ? value : undefined } })
              }
              options={[
                { value: "", label: copy.allPlatforms },
                { value: "ios", label: platformName("ios") },
                { value: "android", label: platformName("android") },
              ]}
            />
            <PeriodSelect label={copy.period} value={period} onChange={setPeriod} />
          </>
        }
      />

      <Metrics label={copy.kpis(label)}>
        <Kpi
          icon={<CheckIcon />}
          title={copy.succeeded.title}
          context={copy.succeeded.context(label)}
          value={share(summary.successRate)}
          tone={summary.successRate !== null && summary.successRate < 0.8 ? "bad" : undefined}
          footer={
            summary.successRate === null ? (
              <span>{copy.succeeded.none}</span>
            ) : (
              <>
                <Tick tone="ok">{copy.succeeded.ok(summary.succeeded)}</Tick>
                <Tick tone="bad">{copy.succeeded.failed(summary.failed)}</Tick>
              </>
            )
          }
        />
        {platforms.map((platform) => {
          const time = summarizeBuilds(trend.runs, { days: period, platform, now });
          return (
            <Kpi
              key={platform}
              icon={<ClockIcon />}
              title={copy.buildTime.title(platformName(platform))}
              context={copy.buildTime.context}
              value={time.p50 === null ? "—" : durationLabel(time.p50)}
              footer={
                time.p95 === null ? (
                  <span>{copy.buildTime.none}</span>
                ) : (
                  <>
                    <Tick tone={platform === "ios" ? "info" : "ok"}>{copy.buildTime.p95(durationLabel(time.p95))}</Tick>
                    <Tick tone="muted">{copy.buildTime.count(time.timed)}</Tick>
                  </>
                )
              }
            />
          );
        })}
        <Kpi
          icon={<StoreIcon />}
          link={
            <Link to="/projects/$projectId/submissions" params={{ projectId }}>
              {copy.lead.title}
            </Link>
          }
          title={copy.lead.title}
          context={copy.lead.context}
          value={lead.p50 === null ? "—" : durationLabel(lead.p50)}
          footer={
            lead.reached === 0 ? (
              <span>{copy.lead.none}</span>
            ) : lead.p95 === null ? (
              <span>{copy.lead.unmeasured}</span>
            ) : (
              <>
                <Tick tone="muted">{copy.lead.p95(durationLabel(lead.p95))}</Tick>
                <Tick tone="muted">{copy.lead.count(lead.measured)}</Tick>
              </>
            )
          }
        />
      </Metrics>

      <div className="layout">
        <Card className="span-12" title={copy.outcomes.title} description={`${copy.outcomes.description}, ${label.toLowerCase()}`}>
          <DailyBars
            rows={days}
            series={[
              { key: "succeeded", label: copy.outcomes.succeeded, color: "var(--viz-muted)" },
              { key: "failed", label: copy.outcomes.failed, color: "var(--viz-bad)" },
            ]}
            caption={copy.outcomes.caption}
            counts
            empty={copy.outcomes.empty}
            legendValues={{
              succeeded: days.reduce((total, day) => total + day.succeeded, 0),
              failed: days.reduce((total, day) => total + day.failed, 0),
            }}
            height={200}
          />
        </Card>
        <Card className="span-6" title={copy.times.title} description={`${copy.times.description}, ${label.toLowerCase()}`}>
          <div className="trend-grid">
            {platforms.map((platform) => (
              <PlatformTrend
                key={platform}
                platform={platform}
                runs={runs}
                value={(run) => (run.seconds === null ? null : run.seconds / 60)}
                format={(value) => `${value.toFixed(1)} min`}
                tickFormat={(value) => `${Math.round(value)} min`}
                label={copy.times.series}
              />
            ))}
          </div>
        </Card>
        <Card
          className="span-6"
          title={copy.size.title}
          description={`${copy.size.description}, ${label.toLowerCase()}`}
          footer={
            jumps.length === 0 ? (
              <Tick tone="ok">{copy.size.noJumps}</Tick>
            ) : (
              <ul className="size-jumps" aria-label={copy.size.jumps}>
                {jumps.slice(0, 3).map((jump) => (
                  <li key={jump.id}>
                    <Tick tone="warn">
                      <Link to="/projects/$projectId/builds/$buildId" params={{ projectId, buildId: jump.id }}>
                        {platformName(jump.platform)} {jump.version} ({jump.build_number})
                      </Link>{" "}
                      {copy.size.jump(bytes(jump.from), bytes(jump.to), signed(jump.change))}
                    </Tick>
                  </li>
                ))}
              </ul>
            )
          }
        >
          <div className="trend-grid">
            {platforms.map((platform) => (
              <PlatformTrend
                key={platform}
                platform={platform}
                runs={runs}
                value={(run) => (run.artifact_size ? run.artifact_size / MB : null)}
                format={(value) => `${value.toFixed(1)} MB`}
                tickFormat={(value) => `${Math.round(value)} MB`}
                label={copy.size.series}
              />
            ))}
          </div>
        </Card>

        <Card className="span-12" title={copy.table.title} description={copy.table.description(builds.length)} flush>
          <TableToolbar>
            <Segmented label={copy.table.status}>
              {statusFilters.map((status) => (
                <Link key={status ?? "any"} to="." search={{ ...search, status }} aria-current={search.status === status}>
                  {status ? statusLabel(status) : copy.table.anyStatus}
                  <span className="count">{status ? (statusCounts[status] ?? 0) : allCount}</span>
                </Link>
              ))}
            </Segmented>
            <SearchField label={copy.table.search} placeholder={copy.table.placeholder} value={view.query} onChange={view.setQuery} />
          </TableToolbar>
          {builds.length === 0 ? (
            <Empty icon={<BuildIcon />} title={copy.table.emptyTitle} command={copy.table.command}>
              {search.platform || search.status ? copy.table.emptyFiltered : copy.table.empty}
            </Empty>
          ) : view.total === 0 ? (
            <Empty icon={<SearchIcon />}>{copy.table.noResults}</Empty>
          ) : (
            <DataTable
              label={copy.table.label}
              short
              head={
                <tr>
                  <SortHeader view={view} column="build">
                    {copy.table.columns.build}
                  </SortHeader>
                  <SortHeader view={view} column="status">
                    {copy.table.columns.status}
                  </SortHeader>
                  <th>{copy.table.columns.profile}</th>
                  <th>{copy.table.columns.commit}</th>
                  <th>{copy.table.columns.fingerprint}</th>
                  <SortHeader view={view} column="started">
                    {copy.table.columns.started}
                  </SortHeader>
                  <SortHeader view={view} column="duration" num>
                    {copy.table.columns.duration}
                  </SortHeader>
                </tr>
              }
            >
              {view.rows.map((build) => (
                <tr key={build.id}>
                  <td>
                    <div className="cell-main">
                      <Link data-row-link to="/projects/$projectId/builds/$buildId" params={{ projectId, buildId: build.id }}>
                        {build.version ?? "?"} ({build.build_number ?? "?"})
                      </Link>
                    </div>
                    <div className="cell-sub">
                      <Platform value={build.platform} />
                    </div>
                  </td>
                  <td>
                    <Badge value={build.status} />
                    {build.error_code ? <div className="cell-sub mono">{build.error_code}</div> : null}
                  </td>
                  <td>
                    {build.profile}
                    <div className="cell-sub">{build.distribution}</div>
                  </td>
                  <td>
                    <Hash value={build.git_commit} length={8} />
                    {build.git_dirty ? <span className="cell-sub">{copy.table.localChanges}</span> : null}
                    {build.git_branch ? <div className="cell-sub">{build.git_branch}</div> : null}
                  </td>
                  <td>
                    <Hash value={build.runtime_fingerprint} />
                  </td>
                  <td>
                    <Time value={build.started_at} />
                  </td>
                  <td className="num">
                    <Duration from={build.started_at} to={build.finished_at} />
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
          <Pagination view={view} label={copy.table.label} />
        </Card>
      </div>
    </div>
  );
}
