import { expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { groupCommits, prepareReleaseNotes } from "../../src/ota/changelog.ts";
import { inTemp, testGit } from "./support.ts";

test("groups only features, fixes, performance and breaking changes", () => {
  expect(
    groupCommits([
      { subject: "feat(search): Add filters", body: "" },
      { subject: "fix: Restore focus", body: "" },
      { subject: "fix: Restore focus", body: "" },
      { subject: "perf!: Replace the cache", body: "" },
      { subject: "refactor: Remove legacy route", body: "BREAKING CHANGE: The route is gone." },
      { subject: "perf: Speed up startup", body: "" },
      { subject: "docs: Update setup", body: "" },
      { subject: "Improve offline copy", body: "" },
    ]),
  ).toEqual({
    features: ["Add filters"],
    fixes: ["Restore focus"],
    breaking: ["Replace the cache", "Remove legacy route"],
    performance: ["Speed up startup"],
  });
});

test("redacts token-like strings after stripping invisible controls and caps generated entries", () => {
  const tokens = [
    "ghp_" + "Z".repeat(36),
    "sk-testABC123456789",
    "eyJabc123.eyJdef456.signature123",
    "Bearer synthetic-auth-value",
    'api_key="test example"',
    "https://demo:synthetic@service.invalid",
    "m7NptDg4Jr6Zb2Ux9Fa0Vz8Kw3EYcLq1",
  ];
  const entries = groupCommits([
    ...tokens.map((token, index) => ({
      subject: `fix: Example ${index} ${token.slice(0, 3)}\u200b${token.slice(3)}\u202e`,
      body: "",
    })),
    { subject: "feat: " + "😀".repeat(320), body: "" },
  ]);
  expect(entries.fixes).toEqual([
    "Example 0 [REDACTED]",
    "Example 1 [REDACTED]",
    "Example 2 [REDACTED]",
    "Example 3 Bearer [REDACTED]",
    "Example 4 api_key=[REDACTED]",
    "Example 5 https://[REDACTED]@service.invalid",
    "Example 6 [REDACTED]",
  ]);
  expect(entries.features).toEqual(["😀".repeat(300)]);
});

test("generates first-publish notes from app commits only and keeps Git metadata opt-in", () =>
  inTemp(async (root) => {
    const git = testGit(root);
    const app = join(root, "apps", "example");
    await mkdir(app, { recursive: true });
    await writeFile(join(app, "app.ts"), "initial");
    git.commit("feat: Initial app");
    await writeFile(join(root, "internal.md"), "internal");
    git.commit("fix: Unrelated infrastructure");
    await writeFile(join(app, "app.ts"), "updated");
    git.commit("perf: Quicker boot");

    const normal = await prepareReleaseNotes(app, { message: "Ready" }, {});
    expect(await normal.forPrevious()).toEqual({ message: "Ready" });
    const rollback = await prepareReleaseNotes(
      app,
      { changelogFromGit: true, rollback: "embedded" },
      {},
    );
    expect(await rollback.forPrevious()).toEqual({});
    const notes = await prepareReleaseNotes(app, { changelogFromGit: true }, {});
    expect(await notes.forPrevious()).toEqual({
      sourceCommit: git.run("rev-parse", "HEAD"),
      changelog: { features: ["Initial app"], performance: ["Quicker boot"] },
    });
  }));

test("uses the previous commit or the publication time when a Git baseline is unavailable", () =>
  inTemp(async (root) => {
    const git = testGit(root);
    async function commit(title: string, date: string) {
      await writeFile(join(root, "app.ts"), title);
      git.commit(title, date);
    }
    await commit("feat: Already published", "2026-10-01T10:00:00Z");
    const previous = git.run("rev-parse", "HEAD");
    await commit("fix: At the publication cutoff", "2026-10-01T11:00:00Z");
    await commit("perf: After publication", "2026-10-01T11:00:01Z");
    const notes = await prepareReleaseNotes(root, { changelogFromGit: true }, {});
    const createdAt = "2026-10-01T11:00:00Z";
    expect(
      (await notes.forPrevious({ createdAt, metadata: { sourceCommit: previous } })).changelog,
    ).toEqual({ fixes: ["At the publication cutoff"], performance: ["After publication"] });
    for (const metadata of [{}, { sourceCommit: "a".repeat(40) }]) {
      expect((await notes.forPrevious({ createdAt, metadata })).changelog).toEqual({
        performance: ["After publication"],
      });
    }
  }));

test("caps file entries, removes controls from public notes and enforces the UTF-8 budget", () =>
  inTemp(async (root) => {
    const path = join(root, "notes.txt");
    await writeFile(path, "\u202e- A\u200b fix\n- " + "é".repeat(500));
    const notes = await prepareReleaseNotes(
      root,
      {
        changelog: "notes.txt",
        message: "Avail\u2066able\ufeff now",
      },
      { version: "1.\u200d2" },
    );
    expect(await notes.forPrevious()).toEqual({
      version: "1.2",
      message: "Available now",
      changelog: { other: ["A fix", "é".repeat(300)] },
    });
    await writeFile(path, "é".repeat(4_200));
    await expect(prepareReleaseNotes(root, { changelog: "notes.txt" }, {})).rejects.toThrow(
      "8 KiB",
    );
  }));

test("generated notes stay within the manifest budget even with long UTF-8 entries", () =>
  inTemp(async (root) => {
    const git = testGit(root);
    for (let index = 0; index < 12; index++) {
      await writeFile(join(root, "app.ts"), String(index));
      git.commit(`fix: Repair ${index} ${"😀".repeat(320)}`);
    }
    const notes = await prepareReleaseNotes(root, { changelogFromGit: true }, {});
    const generated = await notes.forPrevious();
    expect((generated.changelog as { fixes: string[] }).fixes).toHaveLength(6);
    expect(Buffer.byteLength(JSON.stringify(generated))).toBeLessThanOrEqual(8 * 1024);
  }));
