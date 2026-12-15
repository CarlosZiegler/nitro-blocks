import { buttonVariants } from "../components/reui/button.tsx";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { BuildIcon, HealthIcon, LaunchIcon, StoreIcon, UpdateIcon } from "../components/icons.tsx";
import {
  Badge,
  BarList,
  Card,
  DataTable,
  Delta,
  Duration,
  durationLabel,
  Empty,
  Hash,
  integer,
  Kpi,
  Meter,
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
import { summarizeBuilds, summarizeLeadTimes } from "../lib/stats.ts";
import { DailyBars, Spark } from "../components/viz.tsx";
import { loadOverview } from "../server/fns.ts";

export const Route = createFileRoute("/projects/$projectId/")({
  loader: ({ params }) => loadOverview({ data: { projectId: params.projectId } }),
  component: Overview,
});

const copy = {
  count: {
    launches: (count: number) => `${integer.format(count)} launches`,
    failed: (count: number) => `${integer.format(count)} failed`,
    succeeded: (count: number) => `${integer.format(count)} succeeded`,
  },
  title: "Overview",
  description: "How the current release is doing, from the build machine to the first screen on a device.",
  pipeline: "Release pipeline",
  builds: {
    title: "Build success",
    context: "Finished builds, last 7 days",
    delta: "Change in success rate against the 7 days before",
    none: "No finished build in 7 days",
    of: (succeeded: number, finished: number) => `${succeeded} of ${finished} succeeded`,
    median: (time: string) => `p50 ${time}`,
  },
  lead: {
    title: "Commit to testers",
    context: "Median, last 30 days",
    none: "No build reached testers in 30 days",
    unmeasured: "Builds reached testers without a commit time",
    platform: (platform: string, time: string) => `${platform} ${time}`,
  },
  ota: {
    title: "OTA adoption",
    context: "Newest production update, eligible installs that confirmed it",
    none: "Nothing published to production yet",
    update: (platform: string, sequence: number, rollout: number) => `${platform} #${sequence}, rollout ${rollout}%`,
  },
  launches: {
    title: "Launch-failure-free sessions",
    context: "Last 7 days",
    none: "No session reported in 7 days",
    failed: (count: number) => `${integer.format(count)} failed`,
    sessions: (count: number) => `${integer.format(count)} sessions`,
  },
  devices: {
    title: "Active devices by app version",
    description: "Installs whose newest launch was in the last 7 days, by the version it ran",
    label: "Active devices by app version",
    emptyTitle: "No device yet",
    empty: "Release builds with nitro-blocks-observe report each launch here.",
    total: (count: number) => `${integer.format(count)} active devices`,
    link: "Launch health",
  },
  channels: {
    title: "Channels",
    description: "Newest update per channel and the share of eligible installs that confirmed it",
    link: "Updates",
    emptyTitle: "No channel yet",
    empty: "Set an OTA server in Settings, or publish with nitro-ship.",
    syncFailed: "Sync failed",
    meter: (name: string) => `Eligible installs on ${name}`,
  },
  failureChart: {
    title: "Failed launches per 1,000",
    description: "Launches whose bundle did not evaluate or mount",
    period: "Failed launch chart period",
    caption: "Failed launches per 1,000 launches, per UTC day",
    empty: "No launch reported in this period.",
    series: "Failed per 1,000",
    footer: "UTC days; today so far",
  },
  outcomes: {
    title: "Build outcomes",
    description: "nitro-ship attempts per UTC day",
    period: "Build outcome chart period",
    caption: "Build attempts per day by outcome",
    empty: "No build in this period.",
    succeeded: "Succeeded",
    failed: "Failed",
  },
  latest: {
    title: "Latest builds",
    link: "All builds",
    emptyTitle: "No builds yet",
    empty: "Add a cloud block to nitro-ship.json; every build attempt then shows up here.",
    command: "nitro-ship build --platform ios",
    columns: { build: "Build", status: "Status", fingerprint: "Fingerprint", started: "Started", duration: "Duration" },
  },
  failures: {
    title: "Failures, last 24 hours",
    events: (count: number) => `${count} events reported by devices`,
    link: "Launch health",
    emptyTitle: "All clear",
    empty: "No failed launch, fallback or rollback in the last 24 hours.",
    noDataTitle: "No launch reported",
    noData: "Failures appear here once release builds with nitro-blocks-observe report launches.",
    bundle: (key: string) => `${key} bundle`,
  },
} as const;

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** The four questions of a release as KPI cards, each linking to its page. */
function ReleasePipeline() {
  const { projectId } = Route.useParams();
  const data = Route.useLoaderData();
  const now = data.now;

  // Builds: success rate this week against the week before, and the median build time.
  const week = summarizeBuilds(data.runs, { days: 7, now });
  const fortnight = summarizeBuilds(data.runs, { days: 14, now });
  const before = {
    succeeded: fortnight.succeeded - week.succeeded,
    finished: fortnight.succeeded + fortnight.failed - week.succeeded - week.failed,
  };
  const previousRate = before.finished ? before.succeeded / before.finished : null;

  // Commit to testers, all platforms and per platform.
  const lead = summarizeLeadTimes(data.leads, { days: 30, now });
  const leadByPlatform = (["ios", "android"] as const).map((platform) => ({
    platform,
    summary: summarizeLeadTimes(data.leads, { days: 30, platform, now }),
  }));

  // OTA: newest production publication per app, share of its eligible installs.
  const production = data.adoption.filter((curve) => curve.channel === "production" && curve.population > 0);
  const productionShare = production.length
    ? sum(production.map((curve) => curve.points.at(-1)!.confirmed)) / sum(production.map((curve) => curve.population))
    : null;
  const adoptionSpark = production.length
    ? production[0]!.points.map((_, index) => sum(production.map((curve) => curve.points[index]!.confirmed)))
    : [];

  // Sessions in the last 7 days without a failed launch.
  const { sessions, failed_sessions: failedSessions } = data.health.totals;

  return (
    <Metrics label={copy.pipeline}>
      <Kpi
        icon={<BuildIcon />}
        link={
          <Link to="/projects/$projectId/builds" params={{ projectId }}>
            {copy.builds.title}
          </Link>
        }
        title={copy.builds.title}
        context={copy.builds.context}
        value={share(week.successRate)}
        badge={
          <Delta
            value={week.successRate !== null && previousRate !== null ? (week.successRate - previousRate) * 100 : null}
            unit=" pts"
            label={copy.builds.delta}
          />
        }
        footer={
          week.succeeded + week.failed ? (
            <>
              <Tick tone={week.failed ? "bad" : "ok"}>{copy.builds.of(week.succeeded, week.succeeded + week.failed)}</Tick>
              {week.p50 !== null ? <Tick tone="muted">{copy.builds.median(durationLabel(week.p50))}</Tick> : null}
            </>
          ) : (
            <span>{copy.builds.none}</span>
          )
        }
      />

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
          ) : lead.measured === 0 ? (
            <span>{copy.lead.unmeasured}</span>
          ) : (
            leadByPlatform
              .filter(({ summary }) => summary.p50 !== null)
              .map(({ platform, summary }) => (
                <Tick key={platform} tone={platform === "ios" ? "info" : "ok"}>
                  {copy.lead.platform(platformName(platform), durationLabel(summary.p50!))}
                </Tick>
              ))
          )
        }
      />

      <Kpi
        icon={<UpdateIcon />}
        link={
          <Link to="/projects/$projectId/updates" params={{ projectId }}>
            {copy.ota.title}
          </Link>
        }
        title={copy.ota.title}
        context={copy.ota.context}
        value={share(productionShare)}
        footer={
          production.length ? (
            production.map((curve) => (
              <Tick key={curve.updateId} tone={curve.platform === "ios" ? "info" : "ok"}>
                {copy.ota.update(platformName(curve.platform), curve.sequence, curve.rollout)}
              </Tick>
            ))
          ) : (
            <span>{copy.ota.none}</span>
          )
        }
      >
        {/* A curve needs at least two days with confirmations; one day is just the number above. */}
        {adoptionSpark.filter(Boolean).length > 1 ? <Spark kind="line" values={adoptionSpark} /> : null}
      </Kpi>

      <Kpi
        icon={<LaunchIcon />}
        link={
          <Link to="/projects/$projectId/health" params={{ projectId }}>
            {copy.launches.title}
          </Link>
        }
        title={copy.launches.title}
        context={copy.launches.context}
        value={sessions ? share(1 - failedSessions / sessions, 2) : "—"}
        tone={sessions && failedSessions / sessions > 0.01 ? "bad" : undefined}
        footer={
          sessions === 0 ? (
            <span>{copy.launches.none}</span>
          ) : (
            <>
              <Tick tone={failedSessions ? "bad" : "ok"}>{copy.launches.failed(failedSessions)}</Tick>
              <Tick tone="muted">{copy.launches.sessions(sessions)}</Tick>
            </>
          )
        }
      />
    </Metrics>
  );
}

function Overview() {
  const { projectId } = Route.useParams();
  const data = Route.useLoaderData();
  const [failurePeriod, setFailurePeriod] = useState<Period>(30);
  const [buildPeriod, setBuildPeriod] = useState<Period>(30);
  const buildRows = data.buildDays.slice(-buildPeriod);
  const failureDays = data.launches.slice(-failurePeriod);
  const failureRows = failureDays.map((day) => ({
    day: day.day,
    perThousand: day.launches > 0 ? (day.failures / day.launches) * 1000 : null,
  }));
  const failures24h = data.failureEvents;

  return (
    <div className="page">
      <PageHead title={copy.title} description={copy.description} />

      <ReleasePipeline />

      <div className="layout">
        <Card
          className="span-8"
          title={copy.devices.title}
          description={copy.devices.description}
          aside={
            <Link className={buttonVariants({ variant: "outline", size: "sm", className: "button-link" })} to="/projects/$projectId/health" params={{ projectId }}>
              {copy.devices.link}
            </Link>
          }
          footer={data.devices.total ? <Tick tone="accent">{copy.devices.total(data.devices.total)}</Tick> : undefined}
          flush
        >
          {data.devices.total === 0 ? (
            <Empty icon={<LaunchIcon />} title={copy.devices.emptyTitle}>
              {copy.devices.empty}
            </Empty>
          ) : (
            <BarList
              label={copy.devices.label}
              items={data.devices.byVersion.slice(0, 6).map((row) => ({
                key: `${row.platform}-${row.value}`,
                label: (
                  <>
                    <Platform value={row.platform} /> {row.value}
                  </>
                ),
                value: row.installs,
                display: `${integer.format(row.installs)} · ${share(row.installs / data.devices.total)}`,
              }))}
            />
          )}
        </Card>

        <Card
          className="span-4"
          title={copy.channels.title}
          description={copy.channels.description}
          aside={
            <Link className={buttonVariants({ variant: "outline", size: "sm", className: "button-link" })} to="/projects/$projectId/updates" params={{ projectId }}>
              {copy.channels.link}
            </Link>
          }
          flush
        >
          {data.latest.length === 0 ? (
            <Empty icon={<UpdateIcon />} title={copy.channels.emptyTitle}>
              {copy.channels.empty}
            </Empty>
          ) : (
            <div className="list">
              {data.latest.map((update) => {
                const curve = data.adoption.find((entry) => entry.updateId === update.id);
                const state = data.channels.find((channel) => channel.platform === update.platform && channel.channel === update.channel);
                const share = curve && curve.population ? curve.points.at(-1)!.confirmed / curve.population : 0;
                return (
                  <div className="list-row" key={update.id}>
                    <div className="grow">
                      <div className="cell-main">
                        <Link to="/projects/$projectId/updates/$updateId" params={{ projectId, updateId: update.id }}>
                          {update.channel} #{update.sequence}
                        </Link>
                      </div>
                      <div className="cell-sub">
                        <Platform value={update.platform} /> · <Time value={update.created_at} />
                      </div>
                    </div>
                    {state?.error ? (
                      <Badge value="sync error" tone="bad" label={copy.channels.syncFailed} />
                    ) : (
                      <div style={{ width: 132 }}>
                        <Meter value={share} label={copy.channels.meter(`${update.channel} #${update.sequence}`)} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card
          className="span-6"
          title={copy.failureChart.title}
          description={`${copy.failureChart.description}, ${periodLabel(failurePeriod).toLowerCase()}`}
          aside={<PeriodSelect label={copy.failureChart.period} value={failurePeriod} onChange={setFailurePeriod} />}
          footer={
            <>
              <Tick tone="bad">{copy.count.failed(sum(failureDays.map((day) => day.failures)))}</Tick>
              <Tick tone="muted">{copy.count.launches(sum(failureDays.map((day) => day.launches)))}</Tick>
              <span className="spacer">{copy.failureChart.footer}</span>
            </>
          }
        >
          <DailyBars
            rows={failureRows}
            series={[{ key: "perThousand", label: copy.failureChart.series, color: "var(--viz-bad)" }]}
            caption={copy.failureChart.caption}
            empty={copy.failureChart.empty}
            format={(value) => value.toFixed(1)}
          />
        </Card>

        <Card
          className="span-6"
          title={copy.outcomes.title}
          description={`${copy.outcomes.description}, ${periodLabel(buildPeriod).toLowerCase()}`}
          aside={<PeriodSelect label={copy.outcomes.period} value={buildPeriod} onChange={setBuildPeriod} />}
          footer={
            <>
              <Tick tone="muted">{copy.count.succeeded(sum(buildRows.map((day) => day.succeeded)))}</Tick>
              <Tick tone="bad">{copy.count.failed(sum(buildRows.map((day) => day.failed)))}</Tick>
            </>
          }
        >
          <DailyBars
            rows={buildRows}
            series={[
              { key: "succeeded", label: copy.outcomes.succeeded, color: "var(--viz-muted)" },
              { key: "failed", label: copy.outcomes.failed, color: "var(--viz-bad)" },
            ]}
            caption={copy.outcomes.caption}
            counts
            empty={copy.outcomes.empty}
            legendValues={{
              succeeded: sum(buildRows.map((day) => day.succeeded)),
              failed: sum(buildRows.map((day) => day.failed)),
            }}
          />
        </Card>

        <Card
          className="span-8"
          title={copy.latest.title}
          aside={
            <Link className={buttonVariants({ variant: "outline", size: "sm", className: "button-link" })} to="/projects/$projectId/builds" params={{ projectId }}>
              {copy.latest.link}
            </Link>
          }
          flush
        >
          {data.builds.length === 0 ? (
            <Empty icon={<BuildIcon />} title={copy.latest.emptyTitle} command={copy.latest.command}>
              {copy.latest.empty}
            </Empty>
          ) : (
            <DataTable
              label={copy.latest.title}
              short
              head={
                <tr>
                  <th>{copy.latest.columns.build}</th>
                  <th>{copy.latest.columns.status}</th>
                  <th>{copy.latest.columns.fingerprint}</th>
                  <th>{copy.latest.columns.started}</th>
                  <th className="num">{copy.latest.columns.duration}</th>
                </tr>
              }
            >
              {data.builds.map((build) => (
                <tr key={build.id}>
                  <td>
                    <div className="cell-main">
                      <Link data-row-link to="/projects/$projectId/builds/$buildId" params={{ projectId, buildId: build.id }}>
                        {build.version ?? "?"} ({build.build_number ?? "?"})
                      </Link>
                    </div>
                    <div className="cell-sub">
                      <Platform value={build.platform} /> · {build.profile}
                    </div>
                  </td>
                  <td>
                    <Badge value={build.status} />
                  </td>
                  <td>
                    <Hash value={build.runtime_fingerprint} length={10} />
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
        </Card>

        <Card
          className="span-4"
          title={copy.failures.title}
          description={failures24h ? copy.failures.events(failures24h) : undefined}
          aside={
            <Link className={buttonVariants({ variant: "outline", size: "sm", className: "button-link" })} to="/projects/$projectId/health" params={{ projectId }}>
              {copy.failures.link}
            </Link>
          }
          flush
        >
          {data.failures.length === 0 ? (
            sum(data.launches.map((day) => day.launches)) === 0 ? (
              <Empty icon={<HealthIcon />} title={copy.failures.noDataTitle}>
                {copy.failures.noData}
              </Empty>
            ) : (
              <Empty icon={<HealthIcon />} title={copy.failures.emptyTitle}>
                {copy.failures.empty}
              </Empty>
            )
          ) : (
            <div className="list">
              {data.failures.map((row) => (
                <div className="list-row" key={`${row.platform}-${row.update_key}-${row.type}`}>
                  <Badge value={row.type} />
                  <div className="grow">
                    <Platform value={row.platform} />{" "}
                    {row.update_key.length === 36 ? (
                      <Link to="/projects/$projectId/updates/$updateId" params={{ projectId, updateId: row.update_key }}>
                        <Hash value={row.update_key} length={8} />
                      </Link>
                    ) : (
                      <span className="muted">{copy.failures.bundle(row.update_key)}</span>
                    )}
                  </div>
                  <strong className="tabular">{row.events}</strong>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
