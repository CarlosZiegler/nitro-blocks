import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prefixed, sha256Hex } from "nitro-blocks-cloud-contract";
import { main, type CliDependencies } from "../../src/cli.ts";

function capture(deps: CliDependencies) {
  let stdout = "";
  let stderr = "";
  return async (args: string[]) => {
    stdout = "";
    stderr = "";
    const status = await main(args, {
      ...deps,
      output: {
        color: false,
        stdout: (line) => {
          stdout += line;
        },
        stderr: (line) => {
          stderr += line;
        },
      },
    });
    return { status, stderr, envelope: JSON.parse(stdout), stdout };
  };
}

test("cloud commands use the configured origin, project and credential with JSON output", async () => {
  const credential = prefixed("nct_", 40);
  const projectId = prefixed("prj_", 16);
  const invoke = capture({
    env: { AUTOMATION_TOKEN: credential },
    loadConfig: async () => ({
      app: { name: "Test", version: "1.0.0" },
      profiles: { production: { distribution: "store" } },
      cloud: { url: "https://cloud.example.test", projectId, token: { env: "AUTOMATION_TOKEN" } },
    }),
    cloud: {
      fetch: async (url, init) => {
        expect(String(url)).toBe(`https://cloud.example.test/api/v1/projects/${projectId}/apps`);
        expect(init?.method).toBe("POST");
        expect(new Headers(init?.headers).get("authorization") === `Bearer ${credential}`).toBe(
          true,
        );
        expect(JSON.parse(String(init?.body))).toEqual({
          bundleId: "test.example.app",
          platform: "ios",
        });
        return Response.json({ bundle_id: "test.example.app" });
      },
    },
  });
  const result = await invoke([
    "cloud",
    "apps",
    "register",
    "--bundle-id",
    "test.example.app",
    "--platform",
    "ios",
    "--json",
  ]);
  expect(result).toMatchObject({
    status: 0,
    stderr: "",
    envelope: { ok: true, result: { bundle_id: "test.example.app" } },
  });
  expect(result.stdout).not.toContain(credential);
});

test("saved tokens use a new private file and send only a digest", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ship-cloud-token-"));
  const file = join(dir, "token");
  const credential = prefixed("nct_", 40);
  let digest = "";
  try {
    const invoke = capture({
      env: { NITRO_CLOUD_TOKEN: credential },
      cloud: {
        fetch: async (url, init) => {
          expect(String(url)).toBe("https://cloud.example.test/api/v1/tokens");
          digest = JSON.parse(String(init?.body)).tokenHash;
          return Response.json({ id: prefixed("tok_", 16) });
        },
      },
    });
    const args = [
      "cloud",
      "tokens",
      "create",
      "--url",
      "https://cloud.example.test",
      "--name",
      "Reader",
      "--project",
      prefixed("prj_", 16),
      "--scopes",
      "read",
      "--save-token",
      file,
      "--json",
    ];
    const first = await invoke(args);
    expect(first.status).toBe(0);
    const saved = await readFile(file, "utf8");
    expect(await sha256Hex(saved)).toBe(digest);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(first.stdout).not.toContain(saved);
    expect((await invoke(args)).status).toBe(1);
    expect(await readFile(file, "utf8")).toBe(saved);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
