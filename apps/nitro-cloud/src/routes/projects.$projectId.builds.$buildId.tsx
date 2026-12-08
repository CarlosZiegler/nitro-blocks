import { buttonVariants } from "../components/reui/button.tsx";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertIcon, ArrowLeftIcon, BuildIcon, DownloadIcon, ExternalIcon, StoreIcon } from "../components/icons.tsx";
import {
  Badge,
  bytes,
  Card,
  CopyButton,
  Duration,
  durationLabel,
  Empty,
  Hash,
  PageHead,
  Platform,
  platformName,
  QrCode,
  Tick,
  Time,
} from "../components/ui.tsx";
import { useNow } from "../components/now.tsx";
import { loadBuild } from "../server/fns.ts";

export const Route = createFileRoute("/projects/$projectId/builds/$buildId")({
  loader: ({ params }) => loadBuild({ data: { projectId: params.projectId, buildId: params.buildId } }),
  component: BuildDetail,
});

const copy = {
  crumb: "Builds",
  title: (platform: string, version: string, buildNumber: string) => `${platform} ${version} (${buildNumber})`,
  meta: {
    profile: (profile: string, distribution: string) => `${profile} profile, ${distribution} distribution`,
    started: "started",
  },
  download: "Download artifact",
  facts: {
    title: "Build",
    description: "Where and when this attempt ran",
    id: "Build id",
    copyId: "Copy build id",
    app: "App",
    started: "Started",
    duration: "Duration",
    commit: "Commit",
    branch: (branch: string) => `on ${branch}`,
    localChanges: "Local changes",
    tool: "Tool",
    toolVersion: (version: string) => `nitro-ship ${version}`,
  },
  phases: {
    title: "Phases",
    description: "Each segment is as wide as its share of the build time",
    label: "Build phases",
    empty: "No phase was reported.",
    running: "running",
    failed: "failed",
    count: (count: number) => `${count} ${count === 1 ? "phase" : "phases"}`,
    failedCount: (count: number) => `${count} failed`,
    names: {
      prepare: "Prepare",
      version: "Version",
      build: "Build",
      inspect: "Inspect",
      "upload-artifact": "Upload",
      submit: "Submit",
    } as Record<string, string>,
  },
  install: {
    title: "Install",
    description: "Scan with a phone to open this build",
    none: "Nothing to install from this build yet.",
    empty: "Submit this build, or upload its artifact with nitro-ship, to get a QR code here.",
    qrStore: "QR code for the store page",
    qrDownload: "QR code for the artifact download",
    testFlight: "Open in TestFlight",
    playConsole: "Open in Play Console",
    installTitle: (version: string, buildNumber: string) => `Install ${version} (${buildNumber})`,
    testFlightHint: "Scan with an iPhone that has TestFlight, or open App Store Connect.",
    playConsoleHint: "Opens the release track in Google Play Console.",
    downloadHint: "Private download link, valid for 24 hours.",
    openStore: "Open store page",
    download: "Download",
    copyLink: "Copy link",
  },
  artifact: {
    title: "Artifact",
    description: "The .ipa or .aab this build produced",
    expires: "expires",
    verified: "Verified",
    uploading: "Uploading",
    local: (name: string, size: string) => `${name}, ${size}, kept on the build machine.`,
    empty: "No artifact was reported for this build.",
  },
  runtime: {
    title: "Runtime compatibility",
    description: "Updates reach the installs whose runtime fingerprint matches.",
    fingerprint: "Fingerprint",
    frameworkId: "Framework id",
    hbcVersion: "HBC version",
    descriptor: "Descriptor",
    headerScan: "HBC header scan (fallback)",
    packaged: "Packaged runtime descriptor",
    sdk: "SDK",
    embedded: "Embedded HBC",
    notReported: "Not reported",
    empty: "No runtime descriptor: the build stopped before its artifact could be inspected.",
  },
  submissions: {
    title: "Submissions",
    description: "Uploads to the stores and their confirmed status",
    emptyTitle: "Not submitted",
    empty: "Uploads to App Store Connect or Google Play show up here with the status the store confirms.",
    command: "nitro-ship submit",
    appStore: "App Store Connect",
    googlePlay: "Google Play",
    noTrack: "No track",
    attempt: (attempt: number) => `attempt ${attempt}`,
  },
  log: {
    title: "Log summary",
    description: "Redacted on the build machine; the last 16 KiB",
    empty: "No log summary was reported.",
  },
  sameRuntime: {
    title: "Same runtime",
    description: "Other builds with this fingerprint accept the same updates",
    older: (count: number) => `${count} older ${count === 1 ? "build" : "builds"} share this runtime.`,
  },
} as const;

interface Phase {
  name: string;
  status: string;
  startedAt: string;
  finishedAt?: string;
}

const phaseName = (phase: Phase) => copy.phases.names[phase.name] ?? phase.name;

/** Phases as one bar, each segment as wide as its share of the build time, with a labelled list below. */
function PhaseTimeline({ phases }: { phases: Phase[] }) {
  const now = useNow();
  const seconds = (phase: Phase) =>
    Math.max(
      1,
      Math.round(
        ((phase.finishedAt ? Date.parse(phase.finishedAt) : (now ?? Date.parse(phase.startedAt))) - Date.parse(phase.startedAt)) / 1000,
      ),
    );
  const elapsed = (phase: Phase) => (phase.status === "running" ? copy.phases.running : durationLabel(seconds(phase)));
  const label = (phase: Phase) =>
    `${phaseName(phase)}, ${elapsed(phase)}${phase.status === "failed" ? `, ${copy.phases.failed}` : ""}`;
  return (
    <div className="phases">
      <div className="timeline" aria-hidden="true">
        {phases.map((phase) => (
          <span
            key={`${phase.name}-${phase.startedAt}`}
            data-status={phase.status}
            style={{ ["--share" as string]: seconds(phase) }}
            title={label(phase)}
          />
        ))}
      </div>
      <ol className="phase-list" aria-label={copy.phases.label}>
        {phases.map((phase) => (
          <li key={`${phase.name}-${phase.startedAt}`} data-status={phase.status}>
            <span className="phase-dot" />
            {phaseName(phase)}
            <span className="muted tabular">{elapsed(phase)}</span>
            {phase.status === "failed" ? <span className="error">{copy.phases.failed}</span> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

function BuildDetail() {
  const { projectId } = Route.useParams();
  const { build, runtime, artifacts, submissions, sameFingerprint, links } = Route.useLoaderData();
  const phases = JSON.parse(build.phases) as Phase[];
  const failedPhases = phases.filter((phase) => phase.status === "failed").length;
  const storeLink = submissions.find((submission) => submission.store_url)?.store_url ?? null;
  const install = storeLink ?? links[0]?.url ?? null;
  const ios = build.platform === "ios";
  return (
    <div className="page">
      <PageHead
        crumb={
          <Link to="/projects/$projectId/builds" params={{ projectId }}>
            <ArrowLeftIcon />
            {copy.crumb}
          </Link>
        }
        title={copy.title(platformName(build.platform), build.version ?? "?", build.build_number ?? "?")}
        meta={
          <>
            <Badge value={build.status} />
            <span>{copy.meta.profile(build.profile, build.distribution)}</span>
            <code>{build.bundle_id}</code>
            <span className="muted">
              {copy.meta.started} <Time value={build.started_at} />
            </span>
          </>
        }
        actions={
          links[0] ? (
            <a className={buttonVariants({ variant: "outline", className: "button-link" })} href={links[0].url}>
              <DownloadIcon />
              {copy.download}
            </a>
          ) : null
        }
      />

      {build.error_message ? (
        <div className="callout" role="note">
          <AlertIcon />
          <div>
            <strong className="mono">{build.error_code}</strong>
            <p>{build.error_message}</p>
          </div>
        </div>
      ) : null}

      <div className="layout">
        <Card className="span-7" title={copy.facts.title} description={copy.facts.description}>
          <dl className="facts">
            <dt>{copy.facts.id}</dt>
            <dd>
              <code>{build.id}</code>
              <CopyButton value={build.id} label={copy.facts.copyId} />
            </dd>
            <dt>{copy.facts.app}</dt>
            <dd>
              <Platform value={build.platform} /> <code>{build.bundle_id}</code>
            </dd>
            <dt>{copy.facts.started}</dt>
            <dd>
              <Time value={build.started_at} absolute />
            </dd>
            <dt>{copy.facts.duration}</dt>
            <dd>
              <Duration from={build.started_at} to={build.finished_at} />
            </dd>
            <dt>{copy.facts.commit}</dt>
            <dd>
              <Hash value={build.git_commit} length={12} copy />
              {build.git_branch ? <span className="muted">{copy.facts.branch(build.git_branch)}</span> : null}
              {build.git_dirty ? <Badge value="local changes" tone="warn" label={copy.facts.localChanges} /> : null}
            </dd>
            <dt>{copy.facts.tool}</dt>
            <dd>{copy.facts.toolVersion(build.tool_version ?? "—")}</dd>
          </dl>
        </Card>

        <Card className="span-5" title={copy.install.title} description={install ? copy.install.description : copy.install.none}>
          {install ? (
            <div className="install">
              <div className="qr-tile">
                <QrCode value={install} label={storeLink ? copy.install.qrStore : copy.install.qrDownload} />
              </div>
              <div className="install-text">
                <h3>
                  {storeLink
                    ? ios
                      ? copy.install.testFlight
                      : copy.install.playConsole
                    : copy.install.installTitle(build.version ?? "", build.build_number ?? "?")}
                </h3>
                <p className="muted">
                  {storeLink ? (ios ? copy.install.testFlightHint : copy.install.playConsoleHint) : copy.install.downloadHint}
                </p>
                <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a className={buttonVariants({ size: "sm", className: "button-link" })} href={install} rel="noopener noreferrer" target="_blank">
                    {storeLink ? <ExternalIcon /> : <DownloadIcon />}
                    {storeLink ? copy.install.openStore : copy.install.download}
                  </a>
                  <CopyButton value={install} label={copy.install.copyLink} />
                </span>
              </div>
            </div>
          ) : (
            <Empty icon={<StoreIcon />}>{copy.install.empty}</Empty>
          )}
        </Card>

        <Card
          className="span-7"
          title={copy.phases.title}
          description={phases.length ? copy.phases.description : copy.phases.empty}
          footer={
            phases.length ? (
              <>
                <Tick tone="muted">{copy.phases.count(phases.length)}</Tick>
                {failedPhases ? <Tick tone="bad">{copy.phases.failedCount(failedPhases)}</Tick> : null}
              </>
            ) : undefined
          }
        >
          {phases.length > 0 ? <PhaseTimeline phases={phases} /> : <Empty icon={<BuildIcon />}>{copy.phases.empty}</Empty>}
        </Card>

        <Card className="span-5" title={copy.artifact.title} description={copy.artifact.description} flush>
          {artifacts.length > 0 ? (
            <div className="list">
              {artifacts.map((artifact) => (
                <div className="list-row" key={artifact.id}>
                  <div className="grow">
                    <div className="cell-main">{artifact.file_name}</div>
                    <div className="cell-sub">
                      {bytes(artifact.size)} · {copy.artifact.expires} <Time value={artifact.expires_at} />
                    </div>
                  </div>
                  <Badge
                    value={artifact.status === "complete" ? "verified" : "pending"}
                    label={artifact.status === "complete" ? copy.artifact.verified : copy.artifact.uploading}
                  />
                </div>
              ))}
            </div>
          ) : build.artifact_name ? (
            <Empty icon={<DownloadIcon />}>{copy.artifact.local(build.artifact_name, bytes(build.artifact_size))}</Empty>
          ) : (
            <Empty icon={<DownloadIcon />}>{copy.artifact.empty}</Empty>
          )}
        </Card>

        <Card className="span-7" title={copy.runtime.title} description={copy.runtime.description}>
          {build.runtime_fingerprint ? (
            <dl className="facts">
              <dt>{copy.runtime.fingerprint}</dt>
              <dd>
                <Hash value={build.runtime_fingerprint} length={24} copy />
              </dd>
              <dt>{copy.runtime.frameworkId}</dt>
              <dd>
                <Hash value={runtime?.framework_id as string | undefined} length={24} />
              </dd>
              <dt>{copy.runtime.hbcVersion}</dt>
              <dd>{runtime?.hbc_version ?? "—"}</dd>
              <dt>{copy.runtime.descriptor}</dt>
              <dd>{runtime?.descriptor_source === "hbc-header" ? copy.runtime.headerScan : copy.runtime.packaged}</dd>
              <dt>{copy.runtime.sdk}</dt>
              <dd>{runtime?.sdk_version ?? "—"}</dd>
              <dt>{copy.runtime.embedded}</dt>
              <dd>
                {build.embedded_sha256 ? (
                  <>
                    <Hash value={build.embedded_sha256} length={16} /> <span className="muted">{bytes(build.embedded_size)}</span>
                  </>
                ) : (
                  <span className="muted">{copy.runtime.notReported}</span>
                )}
              </dd>
            </dl>
          ) : (
            <Empty>{copy.runtime.empty}</Empty>
          )}
        </Card>

        <Card className="span-5" title={copy.submissions.title} description={copy.submissions.description} flush>
          {submissions.length === 0 ? (
            <Empty icon={<StoreIcon />} title={copy.submissions.emptyTitle} command={copy.submissions.command}>
              {copy.submissions.empty}
            </Empty>
          ) : (
            <div className="list">
              {submissions.map((submission) => (
                <div className="list-row" key={submission.id}>
                  <div className="grow">
                    <div className="cell-main">
                      {submission.store === "app-store-connect" ? copy.submissions.appStore : copy.submissions.googlePlay}
                    </div>
                    <div className="cell-sub">
                      {submission.track ?? copy.submissions.noTrack} · {copy.submissions.attempt(submission.attempt)} ·{" "}
                      <Time value={submission.started_at} />
                    </div>
                    {submission.message ? <div className="cell-sub error">{submission.message}</div> : null}
                  </div>
                  <Badge value={submission.status} />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card
          className={sameFingerprint.length > 0 ? "span-7" : "span-12"}
          title={copy.log.title}
          description={copy.log.description}
          flush={Boolean(build.log_summary)}
        >
          {build.log_summary ? <pre className="log">{build.log_summary}</pre> : <Empty>{copy.log.empty}</Empty>}
        </Card>

        {sameFingerprint.length > 0 ? (
          <Card
            className="span-5"
            title={copy.sameRuntime.title}
            description={copy.sameRuntime.description}
            footer={sameFingerprint.length > 5 ? <span>{copy.sameRuntime.older(sameFingerprint.length - 5)}</span> : undefined}
            flush
          >
            <div className="list">
              {sameFingerprint.slice(0, 5).map((sibling) => (
                <div className="list-row" key={sibling.id}>
                  <div className="grow">
                    <Link to="/projects/$projectId/builds/$buildId" params={{ projectId, buildId: sibling.id }}>
                      {sibling.version} ({sibling.build_number})
                    </Link>{" "}
                    <span className="cell-sub">
                      <Time value={sibling.started_at} />
                    </span>
                  </div>
                  <Badge value={sibling.status} />
                </div>
              ))}
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
