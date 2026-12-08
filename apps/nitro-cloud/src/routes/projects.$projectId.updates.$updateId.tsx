import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertIcon, ArrowLeftIcon, CheckIcon, HealthIcon, RollbackIcon, UpdateIcon } from "../components/icons.tsx";
import {
  Badge,
  bytes,
  Card,
  CopyButton,
  DataTable,
  Empty,
  Hash,
  integer,
  Kpi,
  Metrics,
  PageHead,
  percent,
  Platform,
  share,
  Tick,
  Time,
} from "../components/ui.tsx";
import { Funnel, TimeSeriesChart } from "../components/viz.tsx";
import { updateRates } from "../lib/stats.ts";
import { loadUpdate } from "../server/fns.ts";

export const Route = createFileRoute("/projects/$projectId/updates/$updateId")({
  loader: ({ params }) => loadUpdate({ data: { projectId: params.projectId, updateId: params.updateId } }),
  component: UpdateDetail,
});

const copy = {
  crumb: "Updates",
  title: (channel: string, sequence: number) => `${channel} #${sequence}`,
  rollbackTo: (target: string) => `Rollback to ${target.slice(0, 8)}`,
  bundle: "Bundle",
  offered: (rollout: number) => `offered to ${rollout}% of installs, published `,
  kpis: "Update health",
  adoptionKpi: {
    title: "Adoption",
    context: "Eligible installs that confirmed it",
    of: (confirmed: number, population: number) => `${integer.format(confirmed)} of ${integer.format(population)} installs`,
    rollout: (rollout: number) => `Rollout ${rollout}%`,
  },
  bootstrap: {
    title: "Bootstrap success",
    context: "Launches of the update that were confirmed",
    confirmed: (count: number) => `${integer.format(count)} confirmed`,
    launches: (count: number) => `${integer.format(count)} launches`,
  },
  rollback: {
    title: "Rollback rate",
    context: "Installs that ran it and rolled it back",
    installs: (count: number) => `${integer.format(count)} rolled back`,
    failed: (count: number) => `${integer.format(count)} failed launches`,
  },
  failedApply: {
    title: "Failed-apply rate",
    context: "Installs offered it that refused it",
    rejected: (count: number) => `${integer.format(count)} rejected`,
    offered: (count: number) => `${integer.format(count)} offered`,
  },
  adoption: {
    title: "Adoption",
    description:
      "Cumulative share of eligible installs that confirmed this update, per UTC day. Eligible: same app, channel and runtime fingerprint, launched in the last 14 days",
    series: "Confirmed",
    caption: "Cumulative share of eligible installs that confirmed the update, per day",
    empty: "No install has confirmed this update yet.",
    firstDay: "Published today. The curve starts once a second day has data; adoption so far is in the cards above.",
    share: (share: string) => `${share} confirmed`,
    installs: (confirmed: number, population: number) =>
      `${integer.format(confirmed)} of ${integer.format(population)} eligible installs`,
  },
  funnel: {
    empty: "No install has been offered this update yet.",
    title: "Funnel",
    description: "Distinct installs, last 14 days",
    caption: "Installs per stage",
    stages: { offered: "Offered", staged: "Staged", launched: "Launched", confirmed: "Confirmed" },
    note: "Confirmed needs markReady and the first native screen. A launch without confirmation can be a crash or the user closing the app.",
  },
  failures: {
    title: "Failures by reason",
    emptyTitle: "No failure",
    empty: "No rejection, rollback or failed launch was reported for this update.",
    columns: { event: "Event", reason: "Reason", installs: "Installs", events: "Events" },
  },
  publication: {
    title: "Publication",
    updateId: "Update id",
    copyId: "Copy update id",
    published: "Published",
    expires: "Expires",
    bundle: "Bundle",
    rollbackTarget: "Serves the rollback target",
    fingerprint: "Fingerprint",
    signingKey: "Signing key",
    recordedBy: "Recorded by",
    sources: { ship: "nitro-ship report", sync: "OTA server sync" },
    targetBuild: "Target build",
    onRuntime: "On this runtime",
    runtime: (running: number, embedded: number, unknown: number) =>
      `${running} running it, ${embedded} on the embedded bundle, ${unknown} unknown`,
    note: (since: string) =>
      `Counts use each install's last observed launch since ${since}, so a rolled-back device never counts twice.`,
  },
} as const;

function UpdateMetrics() {
  const { funnel, curve } = Route.useLoaderData();
  const rates = updateRates(funnel);
  const bootstrap = funnel.executedAttempts ? funnel.confirmedAttempts / funnel.executedAttempts : null;
  const confirmed = curve?.points.at(-1)?.confirmed ?? 0;
  const population = curve?.population ?? 0;
  return (
    <Metrics label={copy.kpis}>
      <Kpi
        icon={<UpdateIcon />}
        title={copy.adoptionKpi.title}
        context={copy.adoptionKpi.context}
        value={population ? share(confirmed / population) : "—"}
        footer={
          <>
            <Tick tone="accent">{copy.adoptionKpi.of(confirmed, population)}</Tick>
            {curve ? <Tick tone="muted">{copy.adoptionKpi.rollout(curve.rollout)}</Tick> : null}
          </>
        }
      />
      <Kpi
        icon={<CheckIcon />}
        title={copy.bootstrap.title}
        context={copy.bootstrap.context}
        value={share(bootstrap, 1)}
        tone={bootstrap !== null && bootstrap < 0.95 ? "bad" : undefined}
        footer={
          <>
            <Tick tone="ok">{copy.bootstrap.confirmed(funnel.confirmedAttempts)}</Tick>
            <Tick tone="muted">{copy.bootstrap.launches(funnel.executedAttempts)}</Tick>
          </>
        }
      />
      <Kpi
        icon={<RollbackIcon />}
        title={copy.rollback.title}
        context={copy.rollback.context}
        value={share(rates.rollback, 1)}
        tone={funnel.rolledBack ? "bad" : undefined}
        footer={
          <>
            <Tick tone={funnel.rolledBack ? "bad" : "muted"}>{copy.rollback.installs(funnel.rolledBack)}</Tick>
            <Tick tone={funnel.launchFailed ? "bad" : "muted"}>{copy.rollback.failed(funnel.launchFailed)}</Tick>
          </>
        }
      />
      <Kpi
        icon={<AlertIcon />}
        title={copy.failedApply.title}
        context={copy.failedApply.context}
        value={share(rates.failedApply, 1)}
        tone={funnel.rejected ? "bad" : undefined}
        footer={
          <>
            <Tick tone={funnel.rejected ? "warn" : "muted"}>{copy.failedApply.rejected(funnel.rejected)}</Tick>
            <Tick tone="muted">{copy.failedApply.offered(funnel.offered)}</Tick>
          </>
        }
      />
    </Metrics>
  );
}

function UpdateDetail() {
  const { projectId } = Route.useParams();
  const { update, funnel, adoption, failures, curve } = Route.useLoaderData();
  const published = update.created_at.slice(0, 10);
  const adoptionRows =
    curve && curve.population
      ? curve.points.filter((point) => point.day >= published).map((point) => ({
          day: point.day,
          share: (point.confirmed / curve.population) * 100,
        }))
      : [];
  const confirmedNow = curve?.points.at(-1)?.confirmed ?? 0;

  return (
    <div className="page">
      <PageHead
        crumb={
          <Link to="/projects/$projectId/updates" params={{ projectId }}>
            <ArrowLeftIcon />
            {copy.crumb}
          </Link>
        }
        title={copy.title(update.channel, update.sequence)}
        meta={
          <>
            <Platform value={update.platform} />
            {update.rollback_to ? (
              <Badge value="rollback" label={copy.rollbackTo(update.rollback_to)} />
            ) : (
              <Badge value="bundle" tone="accent" label={copy.bundle} />
            )}
            <code>{update.bundle_id}</code>
            <span className="muted">
              {copy.offered(update.rollout)}
              <Time value={update.created_at} />
            </span>
          </>
        }
      />

      <UpdateMetrics />

      <div className="layout">
        <Card
          className="span-7"
          title={copy.adoption.title}
          description={copy.adoption.description}
          footer={
            curve && curve.population ? (
              <>
                <Tick tone="accent">{copy.adoption.share(percent(confirmedNow, curve.population))}</Tick>
                <span className="tabular">{copy.adoption.installs(confirmedNow, curve.population)}</span>
              </>
            ) : undefined
          }
        >
          <TimeSeriesChart
            rows={adoptionRows.length > 1 ? adoptionRows : []}
            series={[{ key: "share", label: copy.adoption.series, color: "var(--viz-1)" }]}
            caption={copy.adoption.caption}
            empty={adoptionRows.length === 1 && confirmedNow ? copy.adoption.firstDay : copy.adoption.empty}
            format={(value) => `${value.toFixed(1)}%`}
            height={220}
          />
        </Card>
        <Card
          className="span-5"
          title={copy.funnel.title}
          description={copy.funnel.description}
          footer={<span>{copy.funnel.note}</span>}
        >
          <Funnel
            caption={copy.funnel.caption}
            empty={copy.funnel.empty}
            stages={[
              { label: copy.funnel.stages.offered, value: funnel.offered },
              { label: copy.funnel.stages.staged, value: funnel.staged },
              { label: copy.funnel.stages.launched, value: funnel.executed },
              { label: copy.funnel.stages.confirmed, value: funnel.confirmed },
            ]}
          />
        </Card>

        <Card className="span-7" title={copy.failures.title} flush>
          {failures.length === 0 ? (
            <Empty icon={<HealthIcon />} title={copy.failures.emptyTitle}>
              {copy.failures.empty}
            </Empty>
          ) : (
            <DataTable
              label={copy.failures.title}
              short
              head={
                <tr>
                  <th>{copy.failures.columns.event}</th>
                  <th>{copy.failures.columns.reason}</th>
                  <th className="num">{copy.failures.columns.installs}</th>
                  <th className="num">{copy.failures.columns.events}</th>
                </tr>
              }
            >
              {failures.map((row) => (
                <tr key={`${row.type}-${row.detail}`}>
                  <td>
                    <Badge value={row.type} />
                  </td>
                  <td className="mono">{row.detail ?? "—"}</td>
                  <td className="num">{row.installs}</td>
                  <td className="num">{row.events}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </Card>

        <Card className="span-5" title={copy.publication.title} footer={<span>{copy.publication.note(adoption.since.slice(0, 10))}</span>}>
          <dl className="facts">
            <dt>{copy.publication.updateId}</dt>
            <dd>
              <Hash value={update.id} length={18} />
              <CopyButton value={update.id} label={copy.publication.copyId} />
            </dd>
            <dt>{copy.publication.published}</dt>
            <dd>
              <Time value={update.created_at} absolute />
            </dd>
            <dt>{copy.publication.expires}</dt>
            <dd>
              <Time value={update.expires_at} absolute />
            </dd>
            <dt>{copy.publication.bundle}</dt>
            <dd>
              {update.bundle_sha256 ? (
                <>
                  <Hash value={update.bundle_sha256} length={16} /> <span className="muted">{bytes(update.bundle_size)}</span>
                </>
              ) : (
                <span className="muted">{copy.publication.rollbackTarget}</span>
              )}
            </dd>
            <dt>{copy.publication.fingerprint}</dt>
            <dd>
              <Hash value={update.runtime_fingerprint} length={20} copy />
            </dd>
            <dt>{copy.publication.signingKey}</dt>
            <dd>{update.key_id ?? "—"}</dd>
            <dt>{copy.publication.recordedBy}</dt>
            <dd>{update.source === "ship" ? copy.publication.sources.ship : copy.publication.sources.sync}</dd>
            {update.target_build_id ? (
              <>
                <dt>{copy.publication.targetBuild}</dt>
                <dd>
                  <Link to="/projects/$projectId/builds/$buildId" params={{ projectId, buildId: update.target_build_id }}>
                    <Hash value={update.target_build_id} length={13} />
                  </Link>
                </dd>
              </>
            ) : null}
            <dt>{copy.publication.onRuntime}</dt>
            <dd>{copy.publication.runtime(adoption.running, adoption.embedded, adoption.unknown)}</dd>
          </dl>
        </Card>
      </div>
    </div>
  );
}
