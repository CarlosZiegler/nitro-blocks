import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeftIcon, ClockIcon, CrashIcon, HealthIcon, LaunchIcon } from "../components/icons.tsx";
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
import { DailyBars } from "../components/viz.tsx";
import type { CrashBreakdownRow } from "nitro-blocks-cloud-contract";
import { crashKindLabel, describeFrame, isInAppFrame } from "../lib/crash.ts";
import { loadCrashGroup } from "../server/fns.ts";

export const Route = createFileRoute("/projects/$projectId/crashes/$groupId")({
  loader: ({ params }) => loadCrashGroup({ data: { projectId: params.projectId, groupId: params.groupId } }),
  component: CrashGroup,
});

const copy = {
  crumb: "Crashes",
  kpis: "Crash group, last 14 days",
  events: { title: "Events", context: "Occurrences in the last 14 days", total: (count: number) => `${integer.format(count)} since first seen` },
  users: { title: "Installs affected", context: "Distinct installs in the last 14 days" },
  seen: { title: "Last seen", context: "Newest occurrence", first: "First seen " },
  stack: {
    title: "Stack trace",
    description: "Newest occurrence, innermost frame first",
    label: "Stack frames",
    symbolicated: "JavaScript frames resolved with the bundle's source map",
    raw: "No source map for this bundle: JavaScript frames show bytecode offsets. nitro-ship uploads maps with each build and update.",
    native: "Native frames show the binary and the offset into it",
    empty: "The report carried no frames. Low-memory exits and some OS reports have none.",
    inApp: "in app",
  },
  occurrence: {
    title: "Newest occurrence",
    when: "When",
    release: "App version",
    bundle: "Bundle",
    embedded: "Embedded bundle",
    unknown: "Unknown",
    os: "OS",
    model: "Device model",
    exception: "Exception",
    session: "Session",
    unattributed: "Reported by a later session",
  },
  daily: {
    title: "Occurrences",
    description: "Events per UTC day, last 14 days",
    caption: "Crash events per day",
    series: "Events",
    empty: "No occurrence in the last 14 days.",
  },
  releases: {
    title: "Releases",
    description: "Store build and bundle that crashed",
    label: "Crashes by release",
    columns: { version: "App version", bundle: "Bundle", events: "Events", users: "Installs" },
  },
  models: { title: "Device models", label: "Crashes by device model" },
  os: { title: "OS versions", label: "Crashes by OS version" },
  recent: {
    title: "Recent occurrences",
    description: (count: number) => `${count} newest, last 14 days`,
    label: "Recent occurrences",
    columns: { when: "When", install: "Install", release: "App version", bundle: "Bundle", device: "Device", stack: "Stack" },
    resolved: "Resolved",
    raw: "Raw",
  },
} as const;

function BundleLabel({ projectId, updateKey, channel, sequence }: { projectId: string; updateKey: string; channel?: string | null; sequence?: number | null }) {
  if (updateKey.length !== 36) {
    return <span className="muted">{updateKey === "embedded" ? copy.occurrence.embedded : copy.occurrence.unknown}</span>;
  }
  return (
    <Link to="/projects/$projectId/updates/$updateId" params={{ projectId, updateId: updateKey }}>
      {channel ? `${channel} #${sequence}` : <Hash value={updateKey} length={8} />}
    </Link>
  );
}

function breakdownItems(rows: CrashBreakdownRow[], total: number) {
  return rows.map((row) => ({
    key: `${row.platform}-${row.value}`,
    label: row.value,
    value: row.events,
    display: `${integer.format(row.events)} · ${share(row.events / Math.max(1, total))}`,
    sub: `${integer.format(row.users)} ${row.users === 1 ? "install" : "installs"}`,
  }));
}

function CrashGroup() {
  const { projectId } = Route.useParams();
  const { group, latest, daily, releases, recent, models, os, events, users } = Route.useLoaderData();
  const frames = latest?.frames ?? [];
  const hasJs = frames.some((frame) => frame.type === "js");

  return (
    <div className="page">
      <PageHead
        crumb={
          <Link to="/projects/$projectId/crashes" params={{ projectId }}>
            <ArrowLeftIcon />
            {copy.crumb}
          </Link>
        }
        title={group.exception_type ?? crashKindLabel(group.kind)}
        meta={
          <>
            <Platform value={group.platform} />
            <Badge value={group.kind} tone={group.fatal ? "bad" : "warn"} label={crashKindLabel(group.kind)} />
            <code>{group.bundle_id}</code>
            {group.culprit ? <code className="muted">{group.culprit}</code> : null}
          </>
        }
      />

      <Metrics label={copy.kpis}>
        <Kpi
          icon={<CrashIcon />}
          title={copy.events.title}
          context={copy.events.context}
          value={integer.format(events)}
          tone={group.fatal && events ? "bad" : undefined}
          footer={<Tick tone="muted">{copy.events.total(group.occurrences)}</Tick>}
        />
        <Kpi icon={<HealthIcon />} title={copy.users.title} context={copy.users.context} value={integer.format(users)} />
        <Kpi
          icon={<ClockIcon />}
          title={copy.seen.title}
          context={copy.seen.context}
          value={<Time value={group.last_seen_at} />}
          footer={
            <span>
              {copy.seen.first}
              <Time value={group.first_seen_at} />
            </span>
          }
        />
      </Metrics>

      <div className="layout">
        <Card
          className="span-8"
          title={copy.stack.title}
          description={copy.stack.description}
          flush
          footer={
            frames.length ? (
              <span>{hasJs ? (latest?.symbolicated ? copy.stack.symbolicated : copy.stack.raw) : copy.stack.native}</span>
            ) : undefined
          }
        >
          {latest?.message ? <p className="crash-message">{latest.message}</p> : null}
          {frames.length === 0 ? (
            <Empty icon={<CrashIcon />}>{copy.stack.empty}</Empty>
          ) : (
            <ol className="stack" aria-label={copy.stack.label}>
              {frames.map((frame, index) => {
                const described = describeFrame(frame);
                const inApp = isInAppFrame(frame);
                return (
                  <li key={index} data-in-app={inApp ? "" : undefined}>
                    <span className="frame-name">
                      {described.name}
                      {inApp ? <span className="visually-hidden"> ({copy.stack.inApp})</span> : null}
                    </span>
                    <span className="frame-location">
                      {described.location}
                      {described.raw ? <span className="frame-raw"> · {described.raw}</span> : null}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </Card>

        <Card className="span-4" title={copy.occurrence.title}>
          {latest ? (
            <dl className="facts">
              <dt>{copy.occurrence.when}</dt>
              <dd>
                <Time value={latest.occurred_at} absolute />
              </dd>
              <dt>{copy.occurrence.release}</dt>
              <dd>
                {latest.app_version ?? "?"} ({latest.build_number ?? "?"})
              </dd>
              <dt>{copy.occurrence.bundle}</dt>
              <dd>
                <BundleLabel projectId={projectId} updateKey={latest.update_key} />
                {latest.bundle_sha256 ? (
                  <>
                    {" "}
                    <Hash value={latest.bundle_sha256} length={10} />
                  </>
                ) : null}
              </dd>
              <dt>{copy.occurrence.os}</dt>
              <dd>
                <Platform value={group.platform} /> {latest.os_version ?? "?"}
              </dd>
              <dt>{copy.occurrence.model}</dt>
              <dd>{latest.device_model ?? "—"}</dd>
              <dt>{copy.occurrence.exception}</dt>
              <dd className="mono">
                {[latest.exception_type, latest.signal, latest.exception_code].filter(Boolean).join(" · ") || "—"}
              </dd>
              <dt>{copy.occurrence.session}</dt>
              <dd>
                <Hash value={latest.session_id} length={13} />
                {latest.attributed ? null : <span className="cell-sub">{copy.occurrence.unattributed}</span>}
              </dd>
            </dl>
          ) : (
            <Empty icon={<CrashIcon />}>{copy.daily.empty}</Empty>
          )}
        </Card>

        <Card className="span-7" title={copy.daily.title} description={copy.daily.description}>
          <DailyBars
            rows={daily.some((day) => day.events) ? daily : []}
            series={[{ key: "events", label: copy.daily.series, color: "var(--viz-bad)" }]}
            caption={copy.daily.caption}
            empty={copy.daily.empty}
            counts
          />
        </Card>
        <Card className="span-5" title={copy.releases.title} description={copy.releases.description} flush>
          {releases.length === 0 ? (
            <Empty icon={<LaunchIcon />}>{copy.daily.empty}</Empty>
          ) : (
            <DataTable
              label={copy.releases.label}
              short
              head={
                <tr>
                  <th>{copy.releases.columns.version}</th>
                  <th>{copy.releases.columns.bundle}</th>
                  <th className="num">{copy.releases.columns.events}</th>
                  <th className="num">{copy.releases.columns.users}</th>
                </tr>
              }
            >
              {releases.map((row) => (
                <tr key={`${row.app_version}-${row.build_number}-${row.update_key}`}>
                  <td>
                    {row.app_version} ({row.build_number})
                  </td>
                  <td>
                    <BundleLabel projectId={projectId} updateKey={row.update_key} channel={row.channel} sequence={row.sequence} />
                  </td>
                  <td className="num tabular">{integer.format(row.events)}</td>
                  <td className="num tabular">{integer.format(row.users)}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </Card>

        <Card className="span-6" title={copy.models.title} flush>
          {models.length === 0 ? (
            <Empty icon={<LaunchIcon />}>{copy.daily.empty}</Empty>
          ) : (
            <BarList label={copy.models.label} color="var(--viz-bad)" items={breakdownItems(models, events)} />
          )}
        </Card>
        <Card className="span-6" title={copy.os.title} flush>
          {os.length === 0 ? (
            <Empty icon={<LaunchIcon />}>{copy.daily.empty}</Empty>
          ) : (
            <BarList label={copy.os.label} color="var(--viz-2)" items={breakdownItems(os, events)} />
          )}
        </Card>

        <Card className="span-12" title={copy.recent.title} description={copy.recent.description(recent.length)} flush>
          {recent.length === 0 ? (
            <Empty icon={<CrashIcon />}>{copy.daily.empty}</Empty>
          ) : (
            <DataTable
              label={copy.recent.label}
              head={
                <tr>
                  <th>{copy.recent.columns.when}</th>
                  <th>{copy.recent.columns.install}</th>
                  <th>{copy.recent.columns.release}</th>
                  <th>{copy.recent.columns.bundle}</th>
                  <th>{copy.recent.columns.device}</th>
                  <th>{copy.recent.columns.stack}</th>
                </tr>
              }
            >
              {recent.map((row) => (
                <tr key={row.event_id}>
                  <td>
                    <Time value={row.occurred_at} />
                  </td>
                  <td>
                    <code>{row.install}</code>
                  </td>
                  <td>
                    {row.app_version ?? "?"} ({row.build_number ?? "?"})
                  </td>
                  <td>
                    <BundleLabel projectId={projectId} updateKey={row.update_key} />
                  </td>
                  <td>
                    {row.device_model ?? "—"} <span className="muted">{row.os_version ?? ""}</span>
                  </td>
                  <td>
                    {row.symbolicated ? (
                      <Badge value="resolved" tone="ok" label={copy.recent.resolved} />
                    ) : (
                      <Badge value="raw" tone="neutral" label={copy.recent.raw} />
                    )}
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
        </Card>
      </div>
    </div>
  );
}
