import { expect, spyOn, test } from "bun:test";
import { generateKeyPairSync, verify } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BuildResult } from "../../src/core/types.ts";
import { androidProvider } from "../../src/android/index.ts";
import { tempProject, type testContext } from "./fixture.ts";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const token = "test-oauth-token";
const oauth = "https://oauth2.googleapis.com/token";
const api =
  "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.example.nitroui/edits";
const upload =
  "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/com.example.nitroui/edits/edit-one/bundles?uploadType=media";

function useAccount(fixture: ReturnType<typeof testContext>) {
  fixture.secret(
    { env: "PLAY_JSON" },
    JSON.stringify({
      type: "service_account",
      client_email: "fixture@example.test",
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
      private_key_id: "fixture-key",
      token_uri: "https://ignored.invalid/token",
    }),
  );
}

function expectToken(init?: RequestInit): Response {
  expect(init?.method).toBe("POST");
  expect(new Headers(init?.headers).get("content-type")).toBe("application/x-www-form-urlencoded");
  const form = new URLSearchParams(String(init?.body));
  expect(form.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
  const [header, claims, signature] = (form.get("assertion") ?? "").split(".");
  expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({
    alg: "RS256",
    typ: "JWT",
    kid: "fixture-key",
  });
  const payload = JSON.parse(Buffer.from(claims, "base64url").toString());
  expect(payload).toMatchObject({
    iss: "fixture@example.test",
    aud: oauth,
    scope: "https://www.googleapis.com/auth/androidpublisher",
  });
  expect(payload.exp - payload.iat).toBe(3600);
  expect(
    verify(
      "RSA-SHA256",
      Buffer.from(`${header}.${claims}`),
      publicKey,
      Buffer.from(signature, "base64url"),
    ),
  ).toBe(true);
  return Response.json({ access_token: token });
}

const artifact: BuildResult = {
  platform: "android",
  artifactPath: "test.aab",
  version: "1.0",
  buildNumber: "12",
};

async function mockPlay(
  run: (calls: string[]) => Promise<void>,
  handler: (url: string, init?: RequestInit) => Response | Promise<Response>,
) {
  const calls: string[] = [];
  const mockedFetch: typeof fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const url = String(input);
      calls.push(`${init?.method} ${url}`);
      expect(init?.redirect).toBe("error");
      if (url === oauth) return expectToken(init);
      expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${token}`);
      if (url === api) {
        expect(init?.body).toBe("{}");
        return Response.json({ id: "edit-one" });
      }
      if (init?.method === "DELETE" && url === `${api}/edit-one`)
        return new Response(null, { status: 204 });
      return handler(url, init);
    },
    {
      preconnect() {
        throw new Error("Unexpected preconnect");
      },
    },
  );
  const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(mockedFetch);
  try {
    await run(calls);
  } finally {
    fetchSpy.mockRestore();
  }
}

test("uploads the raw AAB and commits with the authoritative versionCode and available internal track", async () => {
  await tempProject(async (fixture) => {
    useAccount(fixture);
    await writeFile(join(fixture.ctx.root, "test.aab"), "app bundle content");
    await mockPlay(
      async (calls) => {
        expect(await androidProvider.submit(fixture.ctx, artifact)).toEqual({
          platform: "android",
          message: "Committed Google Play versionCode 19 to internal (completed).",
          url: "https://play.google.com/console/",
        });
        expect(calls).toEqual([
          `POST ${oauth}`,
          `POST ${api}`,
          `POST ${upload}`,
          `GET ${api}/edit-one/tracks`,
          `PUT ${api}/edit-one/tracks/qa`,
          `POST ${api}/edit-one:commit`,
        ]);
      },
      async (url, init) => {
        if (url === upload) {
          expect(new Headers(init?.headers).get("content-type")).toBe("application/octet-stream");
          expect(await (init?.body as Blob).text()).toBe("app bundle content");
          return Response.json({ versionCode: 19 });
        }
        if (url === `${api}/edit-one/tracks`) return Response.json({ tracks: [{ track: "qa" }] });
        if (url === `${api}/edit-one:commit`) {
          expect(init?.body).toBeUndefined();
          return Response.json({ id: "edit-one" });
        }
        expect(url).toBe(`${api}/edit-one/tracks/qa`);
        expect(JSON.parse(String(init?.body))).toEqual({
          track: "qa",
          releases: [{ status: "completed", versionCodes: ["19"] }],
        });
        return Response.json({});
      },
    );
  });
});

for (const stage of ["upload", "track update", "commit"]) {
  test(`deletes the edit after a failed ${stage} without revealing server response text`, async () => {
    await tempProject(async (fixture) => {
      useAccount(fixture);
      await writeFile(join(fixture.ctx.root, "test.aab"), "aab");
      fixture.android.play!.track = "production";
      const fail = new Response("sensitive server diagnostic", { status: 403 });
      await mockPlay(
        async (calls) => {
          await expect(androidProvider.submit(fixture.ctx, artifact)).rejects.toMatchObject({
            code: "PLAY_REQUEST",
            message: expect.stringContaining(
              "Check the service account's app and release permissions",
            ),
          });
          expect(calls.at(-1)).toBe(`DELETE ${api}/edit-one`);
          expect(fixture.plan).not.toContain("sensitive server diagnostic");
        },
        (url) => {
          if (url === upload) return stage === "upload" ? fail : Response.json({ versionCode: 12 });
          if (url === `${api}/edit-one/tracks/production`)
            return stage === "track update" ? fail : Response.json({});
          if (url === `${api}/edit-one:commit` && stage === "commit") return fail;
          throw new Error(`Unexpected fake Play call: ${url}`);
        },
      );
    });
  });
}

test("increments the maximum across bundles and all tracks and deletes the lookup edit", async () => {
  await tempProject(async (fixture) => {
    useAccount(fixture);
    await mockPlay(
      async (calls) => {
        expect(await androidProvider.nextBuildNumber(fixture.ctx)).toBe("28");
        expect(calls).toEqual([
          `POST ${oauth}`,
          `POST ${api}`,
          `GET ${api}/edit-one/tracks`,
          `GET ${api}/edit-one/bundles`,
          `DELETE ${api}/edit-one`,
        ]);
      },
      (url) => {
        if (url.endsWith("/tracks"))
          return Response.json({
            tracks: [
              { releases: [{ versionCodes: ["21", "25"] }] },
              { releases: [{ versionCodes: ["20"] }] },
            ],
          });
        if (url.endsWith("/bundles"))
          return Response.json({ bundles: [{ versionCode: 27 }, { versionCode: 13 }] });
        throw new Error(`Unexpected fake Play call: ${url}`);
      },
    );
  });
});

test("uses Gradle's version code when Play lookup fails or auto-increment is disabled", async () => {
  await tempProject(async (fixture) => {
    useAccount(fixture);
    await mockPlay(
      async (calls) => {
        expect(await androidProvider.nextBuildNumber(fixture.ctx)).toBe("12");
        expect(calls.at(-1)).toBe(`DELETE ${api}/edit-one`);
        expect(fixture.plan.join(" ")).toContain("Falling back to Gradle's versionCode");
        calls.length = 0;
        fixture.ctx.profile = { distribution: "store", autoIncrement: false };
        expect(await androidProvider.nextBuildNumber(fixture.ctx)).toBe("12");
        expect(calls).toEqual([]);
      },
      () => new Response(null, { status: 500 }),
    );
  });
});

test("dry Play plans disclose the HTTP sequence with no fetch, file, or secret access", async () => {
  await tempProject(async (fixture) => {
    const mocked = spyOn(globalThis, "fetch").mockImplementation(
      Object.assign(
        async () => {
          throw new Error("Unexpected fetch");
        },
        {
          preconnect() {
            throw new Error("Unexpected preconnect");
          },
        },
      ),
    );
    try {
      expect(await androidProvider.nextBuildNumber(fixture.ctx)).toBe("12");
      await androidProvider.submit(fixture.ctx, artifact);
      const checks = await androidProvider.doctor(fixture.ctx);
      expect(checks.some(({ name }) => name === "Play OAuth")).toBe(false);
      expect(mocked).not.toHaveBeenCalled();
      expect(fixture.gets).toEqual([]);
      expect(fixture.plan.join("\n")).toContain("assertion=[redacted]");
      expect(fixture.plan.join("\n")).toContain(
        "bundles?uploadType=media (Authorization: Bearer [redacted]",
      );
      expect(fixture.plan.join("\n")).toContain('"versionCodes":["<uploaded-version-code>"]');
      expect(fixture.plan.join("\n")).toContain("On failure after edits.insert, DELETE");
    } finally {
      mocked.mockRestore();
    }
  }, true);
});

test("doctor checks local tools and performs only Google OAuth after parsing the account", async () => {
  await tempProject(async (fixture, directory) => {
    useAccount(fixture);
    const { ctx } = fixture;
    const path = join(directory, "upload.jks");
    await writeFile(path, "fake keystore");
    fixture.secret({ env: "KEY_PATH" }, path);
    fixture.secret({ env: "STORE_PASSWORD" }, "fake-store-password");
    fixture.secret({ env: "KEY_PASSWORD" }, "fake-key-password");
    fixture.run(async ({ command }) =>
      command === "java"
        ? { code: 0, stdout: "", stderr: 'openjdk version "17.0.14"' }
        : { code: 0, stdout: "1.18.3", stderr: "" },
    );
    await mockPlay(
      async (calls) => {
        const checks = await androidProvider.doctor(ctx);
        expect(fixture.calls.map(({ command, args }) => [command, ...args])).toEqual([
          ["java", "-version"],
          ["bundletool", "version"],
        ]);
        expect(checks).toContainEqual({ name: "java", ok: true, message: "java 17.0.14" });
        expect(checks).toContainEqual(expect.objectContaining({ name: "Android NDK", ok: false }));
        expect(checks).toContainEqual(
          expect.objectContaining({ name: "Android signing", ok: true }),
        );
        expect(checks).toContainEqual(
          expect.objectContaining({ name: "Play service account", ok: true }),
        );
        expect(checks).toContainEqual(expect.objectContaining({ name: "Play OAuth", ok: true }));
        expect(calls).toEqual([`POST ${oauth}`]);
        expect(JSON.stringify(checks)).not.toContain("BEGIN PRIVATE KEY");
      },
      () => {
        throw new Error("Doctor contacted Android Publisher");
      },
    );
  });
});

test("stages a production rollout and commits without sending changes for review", async () => {
  await tempProject(async (fixture) => {
    useAccount(fixture);
    await writeFile(join(fixture.ctx.root, "test.aab"), "aab");
    fixture.android.play = {
      ...fixture.android.play!,
      track: "internal",
      changesNotSentForReview: true,
    };
    await mockPlay(
      async (calls) => {
        expect(
          await androidProvider.submit(fixture.ctx, artifact, { track: "production", rollout: 10 }),
        ).toMatchObject({
          message: "Committed Google Play versionCode 31 to production (staged rollout to 10%).",
        });
        expect(calls.slice(2)).toEqual([
          `POST ${upload}`,
          `PUT ${api}/edit-one/tracks/production`,
          `POST ${api}/edit-one:commit?changesNotSentForReview=true`,
        ]);
      },
      async (url, init) => {
        if (url === upload) return Response.json({ versionCode: 31 });
        if (url === `${api}/edit-one/tracks/production`) {
          expect(JSON.parse(String(init?.body))).toEqual({
            track: "production",
            releases: [{ status: "inProgress", versionCodes: ["31"], userFraction: 0.1 }],
          });
          return Response.json({});
        }
        if (url === `${api}/edit-one:commit?changesNotSentForReview=true`) return Response.json({});
        throw new Error(`Unexpected fake Play call: ${url}`);
      },
    );
  });
});

test("explains the draft-app rule when Play rejects the track update", async () => {
  await tempProject(async (fixture) => {
    useAccount(fixture);
    await writeFile(join(fixture.ctx.root, "test.aab"), "aab");
    fixture.android.play!.track = "production";
    await mockPlay(
      async () => {
        await expect(androidProvider.submit(fixture.ctx, artifact)).rejects.toThrow(
          "accepts only draft releases",
        );
      },
      (url) => {
        if (url === upload) return Response.json({ versionCode: 12 });
        if (url === `${api}/edit-one/tracks/production`) {
          return Response.json(
            {
              error: {
                code: 400,
                message: "Only releases with status draft may be created on draft app.",
                status: "INVALID_ARGUMENT",
              },
            },
            { status: 400 },
          );
        }
        throw new Error(`Unexpected fake Play call: ${url}`);
      },
    );
  });
});

test("other 400 responses keep the generic advice and never echo the server text", async () => {
  await tempProject(async (fixture) => {
    useAccount(fixture);
    await writeFile(join(fixture.ctx.root, "test.aab"), "aab");
    fixture.android.play!.track = "production";
    await mockPlay(
      async () => {
        const error = await androidProvider
          .submit(fixture.ctx, artifact, { rollout: 10 })
          .then(() => undefined, (failure: unknown) => failure as Error);
        expect(error?.message).toContain("Check the app, artifact, and target track");
        expect(error?.message).not.toContain("draft");
        expect(error?.message).not.toContain("userFraction secret detail");
      },
      (url) => {
        if (url === upload) return Response.json({ versionCode: 12 });
        if (url === `${api}/edit-one/tracks/production`) {
          return Response.json(
            { error: { code: 400, message: "Invalid userFraction secret detail" } },
            { status: 400 },
          );
        }
        throw new Error(`Unexpected fake Play call: ${url}`);
      },
    );
  });
  const { isDraftAppError } = await import("../../src/android/play-api.ts");
  expect(isDraftAppError("not json")).toBe(false);
  expect(
    isDraftAppError(
      JSON.stringify({ error: { errors: [{ message: "Only releases with status draft may be created on draft app." }] } }),
    ),
  ).toBe(true);
});
