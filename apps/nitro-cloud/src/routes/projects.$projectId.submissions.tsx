import { buttonVariants } from "../components/reui/button.tsx";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertIcon, CheckIcon, ClockIcon, ExternalIcon, SearchIcon, StoreIcon } from "../components/icons.tsx";
import { Pagination, SearchField, SortHeader, TableToolbar, useTableView } from "../components/table.tsx";
import {
  Badge,
  Card,
  DataTable,
  durationLabel,
  Empty,
  Kpi,
  Metrics,
  PageHead,
  Platform,
  platformName,
  Tick,
  Time,
} from "../components/ui.tsx";
import { inWindow } from "../lib/days.ts";
import { leadSeconds, summarizeLeadTimes } from "../lib/stats.ts";
import type { SubmissionRow } from "nitro-blocks-cloud-contract";
import { loadSubmissions } from "../server/fns.ts";

export const Route = createFileRoute("/projects/$projectId/submissions")({
  loader: ({ params }) => loadSubmissions({ data: { projectId: params.projectId } }),
  component: Submissions,
});

const copy = {
  title: "Submissions",
  description:
    "Each upload to App Store Connect or Google Play. An upload is not a review: the status shows how far the store has confirmed it.",
  kpis: "Submissions by status",
  uploads: { title: "Uploads", context: "Started in the last 30 days" },
  waiting: {
    title: "Waiting for the store",
    context: "Not yet confirmed by the store, any age",
    none: "Nothing is waiting for the store",
  },
  available: { title: "Available to testers", context: "Confirmed by the store, last 30 days" },
  failed: { title: "Failed", context: "Not accepted by the store, last 30 days" },
  lead: {
    title: "Commit to testers",
    description: "From the commit nitro-ship built to the store's confirmation that testers can install it, last 30 days",
    label: "Commit to testers lead time",
    emptyTitle: "No build reached testers",
    empty: "nitro-ship release reports the commit time and the store confirmation; finished uploads show up here.",
    p50: (time: string) => `p50 ${time}`,
    p95: (time: string) => `p95 ${time}`,
    unknown: "No commit time",
    columns: { build: "Build", store: "Store and track", committed: "Committed", testers: "Testers", lead: "Lead time" },
  },
  platformCount: (platform: string, count: number) => `${platformName(platform)} ${count}`,
  build: (version: string | null, buildNumber: string | null) => `${version ?? "?"} (${buildNumber ?? "?"})`,
  stores: { appStore: "App Store Connect", googlePlay: "Google Play" },
  table: {
    title: "Uploads",
    description: (count: number) => `${count} newest`,
    label: "Store submissions",
    search: "Search submissions",
    placeholder: "Search version, track or status",
    emptyTitle: "No submissions yet",
    empty: "nitro-ship submit and release report each upload here, with the status the store confirms.",
    command: "nitro-ship submit --platform ios",
    noResults: "No submission matches the search.",
    open: "Open",
    columns: {
      build: "Build",
      store: "Store",
      track: "Track",
      status: "Status",
      attempt: "Attempt",
      started: "Started",
      storePage: "Store page",
    },
  },
} as const;

const waitingStatuses = new Set(["uploading", "uploaded", "processing", "unknown"]);
const platforms = ["ios", "android"] as const;
const storeName = (store: string) => (store === "app-store-connect" ? copy.stores.appStore : copy.stores.googlePlay);

/** One tick per platform with its share of the given submissions. */
function PlatformTicks({ rows }: { rows: SubmissionRow[] }) {
  return platforms.map((platform) => (
    <Tick key={platform} tone={platform === "ios" ? "info" : "ok"}>
      {copy.platformCount(platform, rows.filter((row) => row.platform === platform).length)}
    </Tick>
  ));
}

function SubmissionMetrics({ submissions: all, now }: { submissions: SubmissionRow[]; now: number }) {
  const waiting = all.filter((submission) => waitingStatuses.has(submission.status));
  const submissions = all.filter((submission) => inWindow(submission.started_at, 30, now));
  const available = submissions.filter((submission) => submission.status === "available_to_testers");
  const failed = submissions.filter((submission) => submission.status === "failed");
  return (
    <Metrics label={copy.kpis}>
      <Kpi
        icon={<StoreIcon />}
        title={copy.uploads.title}
        context={copy.uploads.context}
        value={submissions.length}
        footer={<PlatformTicks rows={submissions} />}
      />
      <Kpi
        icon={<ClockIcon />}
        title={copy.waiting.title}
        context={copy.waiting.context}
        value={waiting.length}
        footer={
          waiting.length === 0 ? (
            <span>{copy.waiting.none}</span>
          ) : (
            waiting.slice(0, 2).map((submission) => (
              <Tick key={submission.id} tone={submission.platform === "ios" ? "info" : "ok"}>
                {platformName(submission.platform)} {copy.build(submission.version, submission.build_number)}
              </Tick>
            ))
          )
        }
      />
      <Kpi
        icon={<CheckIcon />}
        title={copy.available.title}
        context={copy.available.context}
        value={available.length}
        footer={<PlatformTicks rows={available} />}
      />
      <Kpi
        icon={<AlertIcon />}
        title={copy.failed.title}
        context={copy.failed.context}
        value={failed.length}
        tone={failed.length ? "bad" : undefined}
        footer={<PlatformTicks rows={failed} />}
      />
    </Metrics>
  );
}

function Submissions() {
  const { projectId } = Route.useParams();
  const { submissions, leads, now } = Route.useLoaderData();
  const lead = summarizeLeadTimes(leads, { days: 30, now });
  const view = useTableView(submissions, {
    text: (submission) =>
      [
        submission.version,
        submission.build_number,
        platformName(submission.platform),
        storeName(submission.store),
        submission.track,
        submission.status,
        submission.message,
      ]
        .filter(Boolean)
        .join(" "),
    sorts: {
      build: (submission) => Number(submission.build_number) || null,
      status: (submission) => submission.status,
      attempt: (submission) => submission.attempt,
      started: (submission) => submission.started_at,
    },
    initialSort: { key: "started", direction: "desc" },
  });

  return (
    <div className="page">
      <PageHead title={copy.title} description={copy.description} />
      {submissions.length > 0 ? <SubmissionMetrics submissions={submissions} now={now} /> : null}
      <Card
        title={copy.lead.title}
        description={copy.lead.description}
        footer={
          lead.p50 !== null && lead.p95 !== null ? (
            <>
              <Tick tone="accent">{copy.lead.p50(durationLabel(lead.p50))}</Tick>
              <Tick tone="muted">{copy.lead.p95(durationLabel(lead.p95))}</Tick>
            </>
          ) : undefined
        }
        flush
      >
        {leads.length === 0 ? (
          <Empty icon={<ClockIcon />} title={copy.lead.emptyTitle}>
            {copy.lead.empty}
          </Empty>
        ) : (
          <DataTable
            label={copy.lead.label}
            short
            head={
              <tr>
                <th>{copy.lead.columns.build}</th>
                <th>{copy.lead.columns.store}</th>
                <th>{copy.lead.columns.committed}</th>
                <th>{copy.lead.columns.testers}</th>
                <th className="num">{copy.lead.columns.lead}</th>
              </tr>
            }
          >
            {leads.map((row) => {
              const seconds = leadSeconds(row);
              return (
                <tr key={row.build_id}>
                  <td>
                    <Link data-row-link to="/projects/$projectId/builds/$buildId" params={{ projectId, buildId: row.build_id }}>
                      <Platform value={row.platform} /> {copy.build(row.version, row.build_number)}
                    </Link>
                  </td>
                  <td>
                    {storeName(row.store)}
                    {row.track ? ` · ${row.track}` : ""}
                  </td>
                  <td>{row.committed_at ? <Time value={row.committed_at} /> : <span className="muted">{copy.lead.unknown}</span>}</td>
                  <td>
                    <Time value={row.testers_at} />
                  </td>
                  <td className="num tabular">{seconds === null ? "—" : durationLabel(seconds)}</td>
                </tr>
              );
            })}
          </DataTable>
        )}
      </Card>
      <Card
        title={copy.table.title}
        description={submissions.length ? copy.table.description(submissions.length) : undefined}
        flush
      >
        {submissions.length === 0 ? (
          <Empty icon={<StoreIcon />} title={copy.table.emptyTitle} command={copy.table.command}>
            {copy.table.empty}
          </Empty>
        ) : (
          <>
            <TableToolbar>
              <SearchField label={copy.table.search} placeholder={copy.table.placeholder} value={view.query} onChange={view.setQuery} />
            </TableToolbar>
            {view.total === 0 ? (
              <Empty icon={<SearchIcon />}>{copy.table.noResults}</Empty>
            ) : (
              <DataTable
                label={copy.table.label}
                head={
                  <tr>
                    <SortHeader view={view} column="build">
                      {copy.table.columns.build}
                    </SortHeader>
                    <th>{copy.table.columns.store}</th>
                    <th>{copy.table.columns.track}</th>
                    <SortHeader view={view} column="status">
                      {copy.table.columns.status}
                    </SortHeader>
                    <SortHeader view={view} column="attempt" num>
                      {copy.table.columns.attempt}
                    </SortHeader>
                    <SortHeader view={view} column="started">
                      {copy.table.columns.started}
                    </SortHeader>
                    <th>{copy.table.columns.storePage}</th>
                  </tr>
                }
              >
                {view.rows.map((submission) => (
                  <tr key={submission.id}>
                    <td>
                      <div className="cell-main">
                        <Link data-row-link to="/projects/$projectId/builds/$buildId" params={{ projectId, buildId: submission.build_id }}>
                          {copy.build(submission.version, submission.build_number)}
                        </Link>
                      </div>
                      <div className="cell-sub">
                        <Platform value={submission.platform} />
                      </div>
                    </td>
                    <td>{storeName(submission.store)}</td>
                    <td>{submission.track ?? <span className="muted">—</span>}</td>
                    <td>
                      <Badge value={submission.status} />
                      {submission.message ? <div className="cell-sub error">{submission.message}</div> : null}
                    </td>
                    <td className="num">{submission.attempt}</td>
                    <td>
                      <Time value={submission.started_at} />
                    </td>
                    <td>
                      {submission.store_url ? (
                        <a className={buttonVariants({ variant: "ghost", size: "sm", className: "button-link" })} href={submission.store_url} target="_blank" rel="noopener noreferrer">
                          <ExternalIcon />
                          {copy.table.open}
                        </a>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </DataTable>
            )}
            <Pagination view={view} label={copy.table.label} />
          </>
        )}
      </Card>
    </div>
  );
}
