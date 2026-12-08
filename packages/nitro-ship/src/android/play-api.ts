import { openAsBlob } from "node:fs";
import type { PlayRelease } from "../core/play-release.ts";
import type { AndroidConfig, Context, PlayTrack } from "../core/types.ts";
import { playServiceAccount, playToken } from "./oauth.ts";
import { AndroidShipError, object } from "./shared.ts";
import { versionCode } from "./project.ts";

const origin = "https://androidpublisher.googleapis.com";
const endpoint = "/androidpublisher/v3";
const plannedEdit = "<edit-id>";

type PlayConfig = NonNullable<AndroidConfig["play"]>;


function fields(value: unknown): Record<string, unknown> {
  const result = object(value);
  if (!result) {
    throw new AndroidShipError(
      "PLAY_RESPONSE",
      "Play returned an invalid response. Check Google Play Developer API availability and try again.",
    );
  }
  return result;
}

function records(value: unknown): Record<string, unknown>[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new AndroidShipError(
      "PLAY_RESPONSE",
      "Play returned an invalid list. Check Google Play Developer API availability and try again.",
    );
  }
  return value.map(fields);
}

/** Reads at most 16 KiB of an error body; anything unreadable is treated as empty. */
async function boundedText(response: Response): Promise<string> {
  try {
    const text = await response.text();
    return text.slice(0, 16_384);
  } catch {
    return "";
  }
}

/** True when Google's JSON error says the app is still a draft, which allows only draft releases. */
export function isDraftAppError(body: string): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return false;
  }
  const error = object(object(parsed)?.error);
  const messages = [
    error?.message,
    ...(Array.isArray(error?.errors) ? error.errors.map((entry) => object(entry)?.message) : []),
  ].filter((message): message is string => typeof message === "string");
  return messages.some((message) => /only releases with status draft may be created on draft app/i.test(message));
}

export class PlayApi {
  private ctx: Context;
  private token: string;
  private path: string;

  private constructor(ctx: Context, token: string, applicationId: string) {
    this.ctx = ctx;
    this.token = token;
    this.path = `/applications/${encodeURIComponent(applicationId)}/edits`;
  }

  static async connect(ctx: Context, applicationId: string, config: PlayConfig): Promise<PlayApi> {
    const account = ctx.dryRun ? undefined : await playServiceAccount(ctx, config.serviceAccount);
    return new PlayApi(ctx, await playToken(ctx, account), applicationId);
  }

  private async request(
    action: string,
    method: string,
    path: string,
    body?: { json: object } | { artifact: string },
  ): Promise<Response | undefined> {
    const url = `${origin}${path}`;
    const content = body && ("json" in body ? "application/json" : "application/octet-stream");
    if (this.ctx.dryRun) {
      const payload = body
        ? "json" in body
          ? JSON.stringify(body.json)
          : JSON.stringify(body.artifact)
        : "";
      this.ctx.log.info(
        `${method} ${url} (Authorization: Bearer [redacted]${content ? `; ${content}; ${payload}` : ""})`,
      );
      return;
    }
    const media = body && "artifact" in body;
    const data =
      body &&
      ("json" in body
        ? JSON.stringify(body.json)
        : await openAsBlob(body.artifact).catch(() => {
            throw new AndroidShipError(
              "PLAY_ARTIFACT",
              "Provide a readable Android App Bundle with --path or build it again.",
            );
          }));
    const response = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        ...(content ? { "content-type": content } : {}),
      },
      body: data,
      redirect: "error",
      signal: AbortSignal.timeout(media ? 600_000 : 30_000),
    }).catch(() => undefined);
    if (!response?.ok) {
      const status = response ? ` (HTTP ${response.status})` : "";
      // Only a 400 body is read, and only to classify it. Server text never reaches the message.
      const draftApp = response?.status === 400 && isDraftAppError(await boundedText(response));
      await response?.body?.cancel().catch(() => undefined);
      const fix =
        response?.status === 401 || response?.status === 403
          ? "Check the service account's app and release permissions in Play Console."
          : response?.status === 404
            ? "Check the application ID, first manual upload, and target track in Play Console."
            : draftApp
              ? "A Play app that is still a draft accepts only draft releases: keep releaseStatus draft and no rollout until its setup tasks are done in Play Console."
              : !response && action === "edits.commit"
              ? "Check the release in Play Console before retrying because the commit response was lost."
              : "Check the app, artifact, and target track in Play Console before retrying.";
      throw new AndroidShipError("PLAY_REQUEST", `Google Play ${action} failed${status}. ${fix}`);
    }
    return response;
  }

  private editPath(edit: string): string {
    return `${endpoint}${this.path}/${edit === plannedEdit ? edit : encodeURIComponent(edit)}`;
  }

  private async insert(): Promise<string> {
    const response = await this.request("edits.insert", "POST", endpoint + this.path, { json: {} });
    if (!response) return plannedEdit;
    const id = fields(await response.json().catch(() => undefined)).id;
    if (typeof id !== "string" || !id) {
      throw new AndroidShipError(
        "PLAY_EDIT_ID",
        "Play did not return an edit ID. Check Play Console before retrying.",
      );
    }
    return id;
  }

  async withEdit<T>(
    operation: (edit: string) => Promise<T>,
    commits = false,
    { changesNotSentForReview = false }: { changesNotSentForReview?: boolean } = {},
  ): Promise<T> {
    const edit = await this.insert();
    let committed = false;
    try {
      const result = await operation(edit);
      if (commits) {
        const query = changesNotSentForReview ? "?changesNotSentForReview=true" : "";
        const response = await this.request(
          "edits.commit",
          "POST",
          `${this.editPath(edit)}:commit${query}`,
        );
        committed = true;
        await response?.body?.cancel().catch(() => undefined);
      }
      return result;
    } finally {
      if (!committed) {
        try {
          const response = await this.request("edits.delete", "DELETE", this.editPath(edit));
          await response?.body?.cancel().catch(() => undefined);
        } catch {
          this.ctx.log.warn(
            "Could not discard the Google Play edit. Check Play Console before retrying.",
          );
        }
      } else if (this.ctx.dryRun) {
        this.ctx.log.info(
          `On failure after edits.insert, DELETE ${origin}${this.editPath(edit)} (Authorization: Bearer [redacted])`,
        );
      }
    }
  }

  private async tracks(edit: string): Promise<Record<string, unknown>[]> {
    const response = await this.request(
      "edits.tracks.list",
      "GET",
      `${this.editPath(edit)}/tracks`,
    );
    return response ? records(fields(await response.json().catch(() => undefined)).tracks) : [];
  }

  async maximumVersionCode(edit: string): Promise<number> {
    const tracks = await this.tracks(edit);
    const response = await this.request(
      "edits.bundles.list",
      "GET",
      `${this.editPath(edit)}/bundles`,
    );
    const bundles = response
      ? records(fields(await response.json().catch(() => undefined)).bundles)
      : [];
    const trackCodes = tracks.flatMap((track) =>
      records(track.releases).flatMap((release) => {
        if (release.versionCodes === undefined) return [];
        if (Array.isArray(release.versionCodes)) return release.versionCodes as unknown[];
        throw new AndroidShipError(
          "PLAY_VERSION_CODES",
          "Play returned invalid track version codes. Check the releases in Play Console.",
        );
      }),
    );
    let maximum = 0;
    for (const raw of [...trackCodes, ...bundles.map((bundle) => bundle.versionCode)]) {
      const code = versionCode(raw);
      if (code === undefined) {
        throw new AndroidShipError(
          "PLAY_VERSION_CODES",
          "Play returned an invalid version code. Check the releases in Play Console.",
        );
      }
      maximum = Math.max(maximum, code);
    }
    return maximum;
  }

  async upload(edit: string, artifact: string): Promise<string> {
    const response = await this.request(
      "edits.bundles.upload",
      "POST",
      `/upload${this.editPath(edit)}/bundles?uploadType=media`,
      { artifact },
    );
    if (!response) return "<uploaded-version-code>";
    const code = versionCode(fields(await response.json().catch(() => undefined)).versionCode);
    if (code === undefined) {
      throw new AndroidShipError(
        "PLAY_UPLOAD_VERSION",
        "The AAB upload returned no valid version code. Check the bundle in Play Console.",
      );
    }
    return String(code);
  }

  async updateTrack(edit: string, release: PlayRelease, code: string): Promise<void> {
    let track: string = release.track;
    if (track === "internal") {
      const tracks = await this.tracks(edit);
      // The publisher API may expose the internal track under its documented alias, qa.
      if (
        !tracks.some((entry) => entry.track === "internal") &&
        tracks.some((entry) => entry.track === "qa")
      )
        track = "qa";
      if (this.ctx.dryRun)
        this.ctx.log.info(
          "Use track qa in the update if tracks.list exposes qa instead of internal.",
        );
    }
    const response = await this.request(
      "edits.tracks.update",
      "PUT",
      `${this.editPath(edit)}/tracks/${encodeURIComponent(track)}`,
      {
        json: {
          track,
          releases: [
            {
              status: release.status,
              versionCodes: [code],
              ...(release.userFraction === undefined ? {} : { userFraction: release.userFraction }),
            },
          ],
        },
      },
    );
    await response?.body?.cancel().catch(() => undefined);
  }
}
