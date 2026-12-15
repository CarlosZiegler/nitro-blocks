import { Button } from "../components/reui/button.tsx";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { AlertIcon, RollbackIcon, SearchIcon, SyncIcon, UpdateIcon } from "../components/icons.tsx";
import { Pagination, SearchField, SortHeader, TableToolbar, useTableView } from "../components/table.tsx";
import { useToast } from "../components/toast.tsx";
import {
  Badge,
  Card,
  DataTable,
  Empty,
  Hash,
  integer,
  Kpi,
  Meter,
  Metrics,
  PageHead,
  Platform,
  platformName,
  share,
  Tick,
  Time,
} from "../components/ui.tsx";
import { updateRates } from "../lib/stats.ts";
import { TimeSeriesChart, type Series } from "../components/viz.tsx";
import type { UpdateRow } from "nitro-blocks-cloud-contract";
import type { AdoptionCurve } from "nitro-blocks-cloud-contract";
import { loadChannels, syncChannels } from "../server/fns.ts";

export const Route = createFileRoute("/projects/$projectId/updates/")({
  loader: ({ params }) => loadChannels({ data: { projectId: params.projectId } }),
  component: Updates,
});

const copy = {
  title: "Updates",
  description:
    "Signed publications per app and channel. The OTA server's confirmed channel stays the source of truth; lowering a rollout only limits future offers.",
  sync: {
    idle: "Sync from OTA server",
    busy: "Syncing…",
    done: (count: number) => `Synced ${count} ${count === 1 ? "channel" : "channels"} from the OTA server.`,
    error: (channel: string, error: string) => `${channel}: ${error}`,
    failed: "Sync failed.",
  },
  kpis: "Channels and publications",
  channels: {
    title: "Channels",
    context: "Apps and channels with a publication",
    synced: (count: number) => `${count} synced`,
    failed: (count: number) => `${count} sync failed`,
  },
  publications: {
    title: "Publications",
    context: "Signed updates on all channels",
    bundles: (count: number) => `${count} ${count === 1 ? "bundle" : "bundles"}`,
    rollbacks: (count: number) => `${count} ${count === 1 ? "rollback" : "rollbacks"}`,
  },
  rollbackRate: {
    title: "Rollback rate",
    context: "Installs that ran an update and rolled it back, last 14 days",
    rolledBack: (count: number) => `${integer.format(count)} rolled back`,
    launched: (count: number) => `${integer.format(count)} ran an update`,
  },
  failedApply: {
    title: "Failed-apply rate",
    context: "Installs offered an update that refused it, last 14 days",
    rejected: (count: number) => `${integer.format(count)} rejected`,
    offered: (count: number) => `${integer.format(count)} were offered one`,
  },
  empty: {
    title: "No updates yet",
    body: "Publish with nitro-ship, or set the OTA server in Settings and sync.",
    command: "nitro-ship update --channel production",
  },
  channel: {
    description: (sequence: number) => `, sequence ${sequence} on the OTA server`,
    syncFailed: "Sync failed",
    synced: "Synced ",
    syncError: (error: string) => `The last sync failed: ${error} The rows below may be behind the OTA server.`,
    rolloutHeading: "Rollout of the newest updates",
    publications: (count: number) => `${count} ${count === 1 ? "publication" : "publications"}`,
    rolledBack: (count: number) => `${integer.format(count)} ${count === 1 ? "install" : "installs"} rolled back`,
    label: (platform: string, channel: string) => `${platformName(platform)} ${channel}`,
    tableLabel: (label: string) => `Updates on ${label}`,
    rollbackTo: (target: string) => `Rollback to ${target === "embedded" ? "embedded" : target.slice(0, 8)}`,
    bundle: "Bundle",
    runtime: "runtime ",
    installs: (count: number) => `${count} ${count === 1 ? "install" : "installs"}`,
    meter: (sequence: number) => `Eligible installs that confirmed #${sequence}`,
    rate: (rate: string, count: number) => `${rate} (${integer.format(count)})`,
    columns: {
      sequence: "Seq",
      update: "Update",
      kind: "Kind",
      rollout: "Rollout",
      confirmed: "Adoption",
      rolledBack: "Rollback rate",
      failedApply: "Failed apply",
      published: "Published",
    },
  },
  rollout: {
    caption: (label: string) => `Share of eligible installs on ${label} that confirmed each update, per UTC day`,
    empty: "No install has confirmed an update on this channel in the last 14 days.",
    firstDay: "Published today. The curve starts once a second day has data; adoption so far is in the table below.",
  },
  history: {
    title: "History",
    description: "Publications reported by nitro-ship and sequences observed on sync",
    label: "Channel history",
    empty: "No channel change recorded.",
    search: "Search channel history",
    placeholder: "Search channel, action or actor",
    noResults: "No channel change matches the search.",
    by: (actor: string, result: string) => `${actor}, ${result}`,
    columns: { when: "When", channel: "Channel", action: "Action", rollout: "Rollout", update: "Update", by: "By" },
  },
} as const;

/** Newest update in the accent, the two before it in receding grays: the story is the newest. */
const curveColors = ["var(--viz-1)", "var(--viz-muted)", "var(--viz-faint)"];
/** The chart sits on the panel's own padding; the table below it runs edge to edge. */
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function RolloutChart({ curves, label }: { curves: AdoptionCurve[]; label: string }) {
  const newestFirst = [...curves].sort((a, b) => b.sequence - a.sequence);
  const series: Series[] = newestFirst.map((curve, index) => ({
    key: `u${curve.sequence}`,
    label: `#${curve.sequence}`,
    color: curveColors[index] ?? "var(--viz-faint)",
    kind: "line",
  }));
  // The curve starts on the day the oldest of these updates was published.
  const published = newestFirst.reduce((day, curve) => (curve.createdAt.slice(0, 10) < day ? curve.createdAt.slice(0, 10) : day), "9999");
  const days = (newestFirst[0]?.points.map((point) => point.day) ?? []).filter((day) => day >= published);
  const rows = days.map((day) => {
    const row: Record<string, number | string | null> & { day: string } = { day };
    for (const curve of newestFirst) {
      const point = curve.points.find((entry) => entry.day === day);
      row[`u${curve.sequence}`] = curve.population && point ? (point.confirmed / curve.population) * 100 : null;
    }
    return row;
  });
  const legendValues = Object.fromEntries(
    newestFirst.map((curve) => [
      `u${curve.sequence}`,
      curve.population ? `${Math.round((curve.points.at(-1)!.confirmed / curve.population) * 100)}%` : "—",
    ]),
  );
  return (
    <TimeSeriesChart
      rows={rows.length > 1 ? rows : []}
      series={series}
      caption={copy.rollout.caption(label)}
      empty={days.length === 1 ? copy.rollout.firstDay : copy.rollout.empty}
      format={(value) => `${Math.round(value)}%`}
      legend
      legendValues={legendValues}
      height={200}
    />
  );
}

function SyncButton() {
  const { projectId } = Route.useParams();
  const router = useRouter();
  const toast = useToast();
  const [syncing, setSyncing] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      disabled={syncing}
      onClick={async () => {
        setSyncing(true);
        try {
          const results = await syncChannels({ data: { projectId } });
          const errors = results.filter((result) => result.error);
          if (errors.length) toast(errors.map((result) => copy.sync.error(result.channel, result.error ?? "")).join(" "), "bad");
          else toast(copy.sync.done(results.length));
          await router.invalidate();
        } catch (cause) {
          toast(cause instanceof Error ? cause.message : copy.sync.failed, "bad");
        } finally {
          setSyncing(false);
        }
      }}
    >
      <SyncIcon />
      {syncing ? copy.sync.busy : copy.sync.idle}
    </Button>
  );
}

function UpdateMetrics({ channelCount }: { channelCount: number }) {
  const { updates, states, funnels } = Route.useLoaderData();
  const failedSyncs = states.filter((state) => state.error).length;
  const rollbacks = updates.filter((update) => update.rollback_to).length;
  const all = Object.values(funnels);
  const total = {
    offered: sum(all.map((funnel) => funnel.offered)),
    staged: sum(all.map((funnel) => funnel.staged)),
    executed: sum(all.map((funnel) => funnel.executed)),
    confirmed: sum(all.map((funnel) => funnel.confirmed)),
    rejected: sum(all.map((funnel) => funnel.rejected)),
    rolledBack: sum(all.map((funnel) => funnel.rolledBack)),
  };
  const rates = updateRates(total);
  return (
    <Metrics label={copy.kpis}>
      <Kpi
        icon={<SyncIcon />}
        title={copy.channels.title}
        context={copy.channels.context}
        value={channelCount}
        footer={
          <>
            <Tick tone="ok">{copy.channels.synced(states.length - failedSyncs)}</Tick>
            {failedSyncs ? <Tick tone="bad">{copy.channels.failed(failedSyncs)}</Tick> : null}
          </>
        }
      />
      <Kpi
        icon={<UpdateIcon />}
        title={copy.publications.title}
        context={copy.publications.context}
        value={updates.length}
        footer={
          <>
            <Tick tone="accent">{copy.publications.bundles(updates.length - rollbacks)}</Tick>
            <Tick tone="warn">{copy.publications.rollbacks(rollbacks)}</Tick>
          </>
        }
      />
      <Kpi
        icon={<RollbackIcon />}
        title={copy.rollbackRate.title}
        context={copy.rollbackRate.context}
        value={share(rates.rollback, 1)}
        tone={total.rolledBack ? "bad" : undefined}
        footer={
          <>
            <Tick tone={total.rolledBack ? "bad" : "muted"}>{copy.rollbackRate.rolledBack(total.rolledBack)}</Tick>
            <Tick tone="muted">{copy.rollbackRate.launched(total.executed)}</Tick>
          </>
        }
      />
      <Kpi
        icon={<AlertIcon />}
        title={copy.failedApply.title}
        context={copy.failedApply.context}
        value={share(rates.failedApply, 1)}
        tone={total.rejected ? "bad" : undefined}
        footer={
          <>
            <Tick tone={total.rejected ? "warn" : "muted"}>{copy.failedApply.rejected(total.rejected)}</Tick>
            <Tick tone="muted">{copy.failedApply.offered(total.offered)}</Tick>
          </>
        }
      />
    </Metrics>
  );
}

function ChannelCard({ rows }: { rows: UpdateRow[] }) {
  const { projectId } = Route.useParams();
  const data = Route.useLoaderData();
  const first = rows[0]!;
  const state = data.states.find((entry) => entry.platform === first.platform && entry.channel === first.channel);
  const label = copy.channel.label(first.platform, first.channel);
  const channelCurves = data.curves.filter((curve) => curve.platform === first.platform && curve.channel === first.channel);
  const rolledBack = sum(rows.map((update) => data.funnels[update.id]?.rolledBack ?? 0));
  return (
    <Card
      title={
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          {first.channel}
          <Platform value={first.platform} />
        </span>
      }
      description={
        <>
          <code>{first.bundle_id}</code>
          {copy.channel.description(state?.sequence ?? first.sequence)}
        </>
      }
      aside={
        state?.error ? (
          <Badge value="sync error" tone="bad" label={copy.channel.syncFailed} />
        ) : state ? (
          <span>
            {copy.channel.synced}
            <Time value={state.synced_at} />
          </span>
        ) : null
      }
      footer={
        <>
          <Tick tone="accent">{copy.channel.publications(rows.length)}</Tick>
          <Tick tone={rolledBack ? "bad" : "muted"}>{copy.channel.rolledBack(rolledBack)}</Tick>
        </>
      }
      flush
    >
      <div className="card-section">
        {state?.error ? (
          <div className="callout" role="note" style={{ marginBottom: 16 }}>
            <AlertIcon />
            <p>{copy.channel.syncError(state.error)}</p>
          </div>
        ) : null}
        <h3 className="visually-hidden">{copy.channel.rolloutHeading}</h3>
        <RolloutChart curves={channelCurves} label={label} />
      </div>
      <DataTable
        label={copy.channel.tableLabel(label)}
        short
        head={
          <tr>
            <th className="num">{copy.channel.columns.sequence}</th>
            <th>{copy.channel.columns.update}</th>
            <th>{copy.channel.columns.kind}</th>
            <th className="num">{copy.channel.columns.rollout}</th>
            <th>{copy.channel.columns.confirmed}</th>
            <th className="num">{copy.channel.columns.rolledBack}</th>
            <th className="num">{copy.channel.columns.failedApply}</th>
            <th>{copy.channel.columns.published}</th>
          </tr>
        }
      >
        {rows.map((update) => {
          const funnel = data.funnels[update.id];
          const rates = funnel ? updateRates(funnel) : null;
          const curve = channelCurves.find((entry) => entry.updateId === update.id);
          return (
            <tr key={update.id}>
              <td className="num">#{update.sequence}</td>
              <td>
                <Link data-row-link to="/projects/$projectId/updates/$updateId" params={{ projectId, updateId: update.id }}>
                  <Hash value={update.id} length={13} />
                </Link>
                <div className="cell-sub">
                  {copy.channel.runtime}
                  <Hash value={update.runtime_fingerprint} length={8} />
                </div>
              </td>
              <td>
                {update.rollback_to ? (
                  <Badge value="rollback" label={copy.channel.rollbackTo(update.rollback_to)} />
                ) : (
                  <Badge value="bundle" tone="accent" label={copy.channel.bundle} />
                )}
              </td>
              <td className="num">{update.rollout}%</td>
              <td style={{ minWidth: 180 }}>
                {curve && curve.population ? (
                  <Meter value={curve.points.at(-1)!.confirmed / curve.population} label={copy.channel.meter(update.sequence)} />
                ) : (
                  <span className="tabular">{funnel ? copy.channel.installs(funnel.confirmed) : "—"}</span>
                )}
              </td>
              <td className="num tabular" data-tone={funnel?.rolledBack ? "bad" : undefined}>
                {funnel && rates?.rollback !== null ? copy.channel.rate(share(rates!.rollback, 1), funnel.rolledBack) : "—"}
              </td>
              <td className="num tabular" data-tone={funnel?.rejected ? "bad" : undefined}>
                {funnel && rates?.failedApply !== null ? copy.channel.rate(share(rates!.failedApply, 1), funnel.rejected) : "—"}
              </td>
              <td>
                <Time value={update.created_at} />
              </td>
            </tr>
          );
        })}
      </DataTable>
    </Card>
  );
}

function History() {
  const { actions } = Route.useLoaderData();
  const view = useTableView(actions, {
    text: (action) => [action.channel, action.action, action.update_id, action.actor, action.result].filter(Boolean).join(" "),
    sorts: {
      when: (action) => action.created_at,
      channel: (action) => action.channel,
      action: (action) => action.action,
      rollout: (action) => action.rollout,
    },
    initialSort: { key: "when", direction: "desc" },
  });
  return (
    <Card title={copy.history.title} description={copy.history.description} flush>
      {actions.length === 0 ? (
        <Empty>{copy.history.empty}</Empty>
      ) : (
        <>
          <TableToolbar>
            <SearchField label={copy.history.search} placeholder={copy.history.placeholder} value={view.query} onChange={view.setQuery} />
          </TableToolbar>
          {view.total === 0 ? (
            <Empty icon={<SearchIcon />}>{copy.history.noResults}</Empty>
          ) : (
            <DataTable
              label={copy.history.label}
              head={
                <tr>
                  <SortHeader view={view} column="when">
                    {copy.history.columns.when}
                  </SortHeader>
                  <SortHeader view={view} column="channel">
                    {copy.history.columns.channel}
                  </SortHeader>
                  <SortHeader view={view} column="action">
                    {copy.history.columns.action}
                  </SortHeader>
                  <SortHeader view={view} column="rollout" num>
                    {copy.history.columns.rollout}
                  </SortHeader>
                  <th>{copy.history.columns.update}</th>
                  <th>{copy.history.columns.by}</th>
                </tr>
              }
            >
              {view.rows.map((action) => (
                <tr key={action.id}>
                  <td>
                    <Time value={action.created_at} />
                  </td>
                  <td>{action.channel}</td>
                  <td>
                    <Badge value={action.action} />
                  </td>
                  <td className="num">{action.rollout === null ? "—" : `${action.rollout}%`}</td>
                  <td>
                    <Hash value={action.update_id} length={13} />
                  </td>
                  <td className="muted">{copy.history.by(action.actor, action.result)}</td>
                </tr>
              ))}
            </DataTable>
          )}
          <Pagination view={view} label={copy.history.label} />
        </>
      )}
    </Card>
  );
}

/** Groups updates by app and channel: production first, then the other channels; iOS before Android within each. */
function byChannel(updates: UpdateRow[]): [string, UpdateRow[]][] {
  const groups = new Map<string, UpdateRow[]>();
  for (const update of updates) {
    const key = `${update.platform}/${update.channel}`;
    groups.set(key, [...(groups.get(key) ?? []), update]);
  }
  return [...groups.entries()].sort(([a], [b]) => {
    const [platformA, channelA] = a.split("/");
    const [platformB, channelB] = b.split("/");
    if (channelA !== channelB) return channelA === "production" ? -1 : channelB === "production" ? 1 : channelA!.localeCompare(channelB!);
    return platformA!.localeCompare(platformB!) * -1;
  });
}

function Updates() {
  const { updates } = Route.useLoaderData();
  const ordered = byChannel(updates);

  return (
    <div className="page">
      <PageHead title={copy.title} description={copy.description} actions={<SyncButton />} />

      {ordered.length === 0 ? (
        <Card>
          <Empty icon={<UpdateIcon />} title={copy.empty.title} command={copy.empty.command}>
            {copy.empty.body}
          </Empty>
        </Card>
      ) : (
        <>
          <UpdateMetrics channelCount={ordered.length} />
          {ordered.map(([key, rows]) => (
            <ChannelCard key={key} rows={rows} />
          ))}
        </>
      )}

      <History />
    </div>
  );
}
