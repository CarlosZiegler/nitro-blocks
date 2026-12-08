import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { KeyIcon, LaunchIcon, PlusIcon } from "../components/icons.tsx";
import { CreateProjectDialog, projectCreationCopy } from "../components/project-creation.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../components/reui/alert-dialog.tsx";
import { Button } from "../components/reui/button.tsx";
import { Checkbox } from "../components/reui/checkbox.tsx";
import { Input } from "../components/reui/input.tsx";
import { useToast } from "../components/toast.tsx";
import { Badge, Card, CopyButton, DataTable, Empty, PageHead, Platform, Tick, Time } from "../components/ui.tsx";
import { AccountTokens } from "../components/account-tokens.tsx";
import { createToken, loadAccountTokens, loadSettings, revokeToken, updateAppOta } from "../server/fns.ts";

export const Route = createFileRoute("/projects/$projectId/settings")({
  loader: async ({ params }) => ({
    ...await loadSettings({ data: { projectId: params.projectId } }),
    accountTokens: await loadAccountTokens(),
  }),
  component: Settings,
});

const copy = {
  title: "Settings",
  description: "Apps, OTA servers and API tokens for this project.",
  readOnly: (role: string) => `Your role is ${role}. Only administrators can change these settings.`,
  apps: {
    title: "Apps",
    description: "Created by the first nitro-ship report for each bundle id and platform",
    emptyTitle: "No apps yet",
    empty: "The first build report from nitro-ship creates the app.",
    command: "nitro-ship build --platform ios",
    ingestKey: "Ingest key, public:",
    copyIngestKey: "Copy ingest key",
    form: (bundleId: string, platform: string) => `OTA server for ${bundleId} on ${platform}`,
    otaServer: "OTA server",
    otaPlaceholder: "https://ota.example.com",
    channels: "Channels",
    save: "Save",
    saved: (bundleId: string) => `Saved the OTA settings for ${bundleId}.`,
    saveFailed: "Could not save the OTA settings.",
    count: (count: number) => `${count} ${count === 1 ? "app" : "apps"}`,
    otaToken: "Set OTA_ADMIN_TOKEN and list trusted origins in OTA_ADMIN_ORIGINS on this Worker to read OTA channel state.",
  },
  create: {
    title: "New API token",
    description: "One per machine or CI job. The token is shown once, right after you create it.",
    form: "Create an API token",
    name: "Name",
    namePlaceholder: "nitro-ship on my Mac",
    scopes: "Scopes",
    submit: "Create token",
    secret: "Copy this token now. It is shown once.",
    copySecret: "Copy token",
    created: "Created the token. Copy it now; it is shown once.",
    failed: "Could not create the token.",
  },
  scopeLabels: [
    { value: "builds:write", label: "Report builds" },
    { value: "updates:write", label: "Report updates" },
    { value: "read", label: "Read" },
    { value: "admin", label: "Manage this project" },
  ],
  tokens: {
    title: "API tokens",
    description: "For nitro-ship and CI. Only a SHA-256 digest is stored.",
    label: "API tokens",
    emptyTitle: "No tokens",
    empty: "Create one for each machine or CI job that reports to this project.",
    never: "Never",
    revoke: "Revoke",
    confirmRevoke: (name: string) => `Revoke “${name}”?`,
    revokeImpact: "Builds and CI jobs using this token will stop reporting.",
    revoking: "Revoking…",
    cancel: "Cancel",
    revoked: (name: string) => `Revoked “${name}”.`,
    revokeFailed: "Could not revoke the token.",
    active: (count: number) => `${count} active`,
    revokedCount: (count: number) => `${count} revoked`,
    columns: { name: "Name", prefix: "Prefix", scopes: "Scopes", lastUsed: "Last used", status: "Status", actions: "Actions" },
  },
  privacy: {
    title: "Privacy",
    description: "What devices send and how long it is kept",
    body: "Devices send a random per-app install id; this Worker stores only an HMAC of it with a server-side salt. Events carry the app version, runtime fingerprint, OS version and an enumerated reason, never names, accounts, device names, IP addresses or free text. Retention is enforced by the installation.",
  },
} as const;

function Settings() {
  const { projectId } = Route.useParams();
  const { apps, tokens, role, otaToken, accountTokens, privacy } = Route.useLoaderData();
  const router = useRouter();
  const toast = useToast();
  const [created, setCreated] = useState<string>();
  const admin = role === "admin";
  const revokedCount = tokens.filter((token) => token.revoked_at).length;
  return (
    <div className="page">
      <PageHead
        title={copy.title}
        description={copy.description}
        actions={admin ? (
          <CreateProjectDialog
            trigger={<Button variant="outline"><PlusIcon />{projectCreationCopy.title}</Button>}
          />
        ) : undefined}
      />
      {admin ? null : (
        <div className="callout" data-tone="warn" role="note">
          <p>{copy.readOnly(role)}</p>
        </div>
      )}

      <div className="layout">
        <Card
          className="span-12"
          title={copy.apps.title}
          description={copy.apps.description}
          aside={apps.length ? <span className="tabular">{copy.apps.count(apps.length)}</span> : undefined}
          footer={otaToken ? undefined : <Tick tone="warn">{copy.apps.otaToken}</Tick>}
          flush
        >
          {apps.length === 0 ? (
            <Empty icon={<LaunchIcon />} title={copy.apps.emptyTitle} command={copy.apps.command}>
              {copy.apps.empty}
            </Empty>
          ) : (
            <div className="list">
              {apps.map((app) => (
                <div className="list-row settings-app" key={app.id}>
                  <div className="settings-app-id">
                    <div className="cell-main">
                      <code>{app.bundle_id}</code>
                    </div>
                    <div className="cell-sub">
                      <Platform value={app.platform} />
                    </div>
                    <div className="cell-sub" style={{ marginTop: 8 }}>
                      {copy.apps.ingestKey} <code>{app.ingest_key}</code>{" "}
                      <CopyButton value={app.ingest_key} label={copy.apps.copyIngestKey} />
                    </div>
                  </div>
                  <form
                    className="inline"
                    aria-label={copy.apps.form(app.bundle_id, app.platform)}
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      try {
                        await updateAppOta({
                          data: {
                            projectId,
                            appId: app.id,
                            otaServer: String(form.get("otaServer") ?? ""),
                            channels: String(form.get("channels") ?? ""),
                          },
                        });
                        toast(copy.apps.saved(app.bundle_id));
                        await router.invalidate();
                      } catch (cause) {
                        toast(cause instanceof Error ? cause.message : copy.apps.saveFailed, "bad");
                      }
                    }}
                  >
                    <label className="field">
                      {copy.apps.otaServer}
                      <Input
                        className="settings-input"
                        type="url"
                        name="otaServer"
                        defaultValue={app.ota_server ?? ""}
                        placeholder={copy.apps.otaPlaceholder}
                        disabled={!admin}
                      />
                    </label>
                    <label className="field">
                      {copy.apps.channels}
                      <Input
                        className="settings-input"
                        type="text"
                        name="channels"
                        defaultValue={(JSON.parse(app.ota_channels) as string[]).join(", ")}
                        disabled={!admin}
                      />
                    </label>
                    <Button type="submit" variant="outline" disabled={!admin}>
                      {copy.apps.save}
                    </Button>
                  </form>
                </div>
              ))}
            </div>
          )}
        </Card>

        {admin ? (
          <Card className="span-12" title="Account">
            <AccountTokens tokens={accountTokens} />
          </Card>
        ) : null}
        {admin ? (
          <Card className="span-12" title={copy.create.title} description={copy.create.description}>
            {created ? (
              <div className="secret" role="status">
                <strong>{copy.create.secret}</strong>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <code>{created}</code>
                  <CopyButton value={created} label={copy.create.copySecret} />
                </span>
              </div>
            ) : null}
            <form
              className="inline"
              aria-label={copy.create.form}
              onSubmit={async (event) => {
                event.preventDefault();
                const target = event.currentTarget;
                const form = new FormData(target);
                try {
                  const { token } = await createToken({
                    data: { projectId, name: String(form.get("name") ?? ""), scopes: form.getAll("scope").map(String) },
                  });
                  setCreated(token);
                  toast(copy.create.created);
                  target.reset();
                  await router.invalidate();
                } catch (cause) {
                  toast(cause instanceof Error ? cause.message : copy.create.failed, "bad");
                }
              }}
            >
              <label className="field">
                {copy.create.name}
                <Input className="settings-input" type="text" name="name" placeholder={copy.create.namePlaceholder} required maxLength={80} />
              </label>
              <fieldset style={{ border: 0, margin: 0, padding: 0, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "end" }}>
                <legend className="visually-hidden">{copy.create.scopes}</legend>
                {copy.scopeLabels.map((scope) => (
                  <label key={scope.value} className="check">
                    <Checkbox name="scope" value={scope.value} defaultChecked={scope.value === "builds:write" || scope.value === "updates:write"} />
                    {scope.label}
                  </label>
                ))}
              </fieldset>
              <Button type="submit">
                {copy.create.submit}
              </Button>
            </form>
          </Card>
        ) : null}

        <Card
          className="span-12"
          title={copy.tokens.title}
          description={copy.tokens.description}
          footer={
            tokens.length ? (
              <>
                <Tick tone="ok">{copy.tokens.active(tokens.length - revokedCount)}</Tick>
                <Tick tone="muted">{copy.tokens.revokedCount(revokedCount)}</Tick>
              </>
            ) : undefined
          }
          flush
        >
          {tokens.length === 0 ? (
            <Empty icon={<KeyIcon />} title={copy.tokens.emptyTitle}>
              {copy.tokens.empty}
            </Empty>
          ) : (
            <DataTable
              label={copy.tokens.label}
              short
              head={
                <tr>
                  <th>{copy.tokens.columns.name}</th>
                  <th>{copy.tokens.columns.prefix}</th>
                  <th>{copy.tokens.columns.scopes}</th>
                  <th>{copy.tokens.columns.lastUsed}</th>
                  <th>{copy.tokens.columns.status}</th>
                  <th>
                    <span className="visually-hidden">{copy.tokens.columns.actions}</span>
                  </th>
                </tr>
              }
            >
              {tokens.map((token) => (
                <tr key={token.id}>
                  <td className="cell-main">{token.name}</td>
                  <td>
                    <code>{token.prefix}…</code>
                  </td>
                  <td className="mono">{token.scopes.join(" ")}</td>
                  <td>{token.last_used_at ? <Time value={token.last_used_at} /> : <span className="muted">{copy.tokens.never}</span>}</td>
                  <td>{token.revoked_at ? <Badge value="revoked" /> : <Badge value="active" />}</td>
                  <td className="num">
                    {admin && !token.revoked_at ? (
                      <RevokeTokenButton
                        name={token.name}
                        onRevoke={async () => {
                          await revokeToken({ data: { projectId, tokenId: token.id } });
                          toast(copy.tokens.revoked(token.name));
                          await router.invalidate();
                        }}
                      />
                    ) : null}
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
        </Card>

        <Card className="span-12" title={copy.privacy.title} description={copy.privacy.description}>
          <p className="note">{copy.privacy.body} Raw details expire after {privacy.detailDays} days, aggregates after {privacy.aggregateDays} days, artifacts after {privacy.artifactDays} days and source maps after {privacy.sourceMapDays} days.</p>
        </Card>
      </div>
    </div>
  );
}


function RevokeTokenButton({ name, onRevoke }: { name: string; onRevoke: () => Promise<void> }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger render={<Button type="button" variant="destructive" size="sm" />}>
        {copy.tokens.revoke}
      </AlertDialogTrigger>
      <AlertDialogContent className="cloud-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{copy.tokens.confirmRevoke(name)}</AlertDialogTitle>
          <AlertDialogDescription>{copy.tokens.revokeImpact}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{copy.tokens.cancel}</AlertDialogCancel>
          <AlertDialogAction
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={async () => {
              setPending(true);
              try {
                await onRevoke();
                setOpen(false);
              } catch {
                toast(copy.tokens.revokeFailed, "bad");
              } finally {
                setPending(false);
              }
            }}
          >
            {pending ? copy.tokens.revoking : copy.tokens.revoke}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
