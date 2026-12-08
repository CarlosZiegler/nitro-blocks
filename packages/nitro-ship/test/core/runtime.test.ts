import { expect, test } from "bun:test";
import { mkdir, readFile, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Redactor } from "../../src/core/redaction.ts";
import { createRunner } from "../../src/core/runner.ts";
import type { PlannedCommand } from "../../src/core/runner.ts";
import { createSecretStore } from "../../src/core/secrets.ts";
import { fakeRunner, inTemp } from "./support.ts";

test("redact a secret across streaming chunks and in JSON-escaped output", () => {
  const redactor = new Redactor();
  redactor.add('synthetic-"first-line"\nsynthetic-second-line');
  let output = "";
  const stream = redactor.stream((text) => {
    output += text;
  });
  stream('first: synthetic-"first-');
  stream('line"\nsynthetic-second');
  stream("-line; done");
  stream("", true);

  expect(output).toBe("first: [REDACTED]; done");
  expect(redactor.redact('process said synthetic-\\"first-line\\"\\nsynthetic-second-line')).toBe(
    "process said [REDACTED]",
  );
});

test("record exact dry-run argv and cwd with secret values and stdin masked", async () => {
  const redactor = new Redactor();
  redactor.add("synthetic-read-value");
  const plan: PlannedCommand[] = [];
  const runner = createRunner({
    redactor,
    cwd: "/synthetic app",
    env: { PUBLIC_SETTING: "production" },
    dryRun: true,
    onCommand: (command) => plan.push(command),
  });

  expect(
    await runner.run(
      "missing-executable-for-test",
      ["--output", "file with spaces", "x=synthetic-read-value", "synthetic-local-value"],
      {
        cwd: "/synthetic app/native",
        env: { TOKEN: "synthetic-env-value" },
        input: "synthetic-stdin-value",
        redact: ["synthetic-local-value"],
      },
    ),
  ).toEqual({ code: 0, stdout: "", stderr: "" });

  expect(plan).toEqual([
    {
      command: "missing-executable-for-test",
      args: ["--output", "file with spaces", "x=[REDACTED]", "[REDACTED]"],
      cwd: "/synthetic app/native",
      env: { PUBLIC_SETTING: "production", TOKEN: "[REDACTED]" },
      stdin: "[REDACTED]",
    },
  ]);
});

test("children do not inherit a parent variable that holds a registered secret", async () => {
  const redactor = new Redactor();
  const previous = { secret: process.env.NS_TEST_SECRET, plain: process.env.NS_TEST_PLAIN };
  process.env.NS_TEST_SECRET = "synthetic-inherited-secret";
  process.env.NS_TEST_PLAIN = "synthetic-public-value";
  redactor.add("synthetic-inherited-secret");
  try {
    const result = await createRunner({ redactor }).run(
      process.execPath,
      ["-e", "console.log(JSON.stringify([process.env.NS_TEST_SECRET ?? null, process.env.NS_TEST_PLAIN ?? null, process.env.NS_TEST_EXPLICIT ?? null]))"],
      { quiet: true, env: { NS_TEST_EXPLICIT: "synthetic-explicit-value" } },
    );
    expect(JSON.parse(result.stdout)).toEqual([
      null,
      "synthetic-public-value",
      "synthetic-explicit-value",
    ]);
  } finally {
    for (const [key, value] of [
      ["NS_TEST_SECRET", previous.secret],
      ["NS_TEST_PLAIN", previous.plain],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("read Keychain and 1Password using quiet commands and preserve secret whitespace", async () => {
  const fake = fakeRunner([{ stdout: " synthetic password \n" }, { stdout: "synthetic value\n" }]);
  const values: string[] = [];
  const store = createSecretStore({
    root: "/unused",
    runner: fake.runner,
    register: (value) => values.push(value),
  });
  expect(await store.get({ keychain: { service: "sample", account: "account" } })).toBe(
    " synthetic password ",
  );
  expect(await store.get({ op: "op://test/item/field" })).toBe("synthetic value\n");
  expect(fake.calls).toEqual([
    {
      command: "security",
      args: ["find-generic-password", "-s", "sample", "-a", "account", "-w"],
      options: { quiet: true },
    },
    {
      command: "op",
      args: ["read", "op://test/item/field", "--no-newline"],
      options: { quiet: true },
    },
  ]);
  expect(values).toEqual([" synthetic password ", "synthetic value\n"]);
});

test("write Keychain values through stdin and read back the item", async () => {
  const value = "synthetic\nmultiline\n";
  const encoded = "nitro-ship:v1:" + Buffer.from(value).toString("base64");
  const fake = fakeRunner([{}, { stdout: encoded + "\n" }]);
  const store = createSecretStore({ root: "/unused", runner: fake.runner, register() {} });
  await store.set({ keychain: { service: 'a "service"', account: "user\\id" } }, value);
  expect(fake.calls).toEqual([
    {
      command: "security",
      args: ["-i", "-q"],
      options: {
        input: `add-generic-password -U -s "a \\"service\\"" -a "user\\\\id" -w "${encoded}"\n`,
        quiet: true,
        redact: [value, encoded],
      },
    },
    {
      command: "security",
      args: ["find-generic-password", "-s", 'a "service"', "-a", "user\\id", "-w"],
      options: { quiet: true },
    },
  ]);
});

test("detect a failed Keychain write even when interactive security exits successfully", async () => {
  const fake = fakeRunner([{}, { stdout: "old-synthetic-value\n" }]);
  const store = createSecretStore({ root: "/unused", runner: fake.runner, register() {} });
  await expect(
    store.set({ keychain: { service: "sample", account: "account" } }, "new-synthetic-value"),
  ).rejects.toThrow("Cannot verify Keychain item");
  await expect(
    store.set({ keychain: { service: "sample\n", account: "account" } }, "new-synthetic-value"),
  ).rejects.toThrow("must be single-line names");
  expect(fake.calls).toHaveLength(2);
});

test("resolve env and external file references and refuse linked files inside a repo", () =>
  inTemp(async (directory) => {
    const root = join(directory, "app");
    const file = join(directory, "private.txt");
    await mkdir(root);
    const fake = fakeRunner();
    const store = createSecretStore({
      root,
      runner: fake.runner,
      register() {},
      env: { SYNTHETIC_KEY: "synthetic-env-value" },
    });
    const ref = { file };
    await store.set(ref, "synthetic-file-value\n");
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(await readFile(file, "utf8")).toBe("synthetic-file-value\n");
    expect(await store.get(ref)).toBe("synthetic-file-value\n");
    expect(await store.get({ env: "SYNTHETIC_KEY" })).toBe("synthetic-env-value");
    expect(await store.has({ env: "UNSET" })).toBe(false);
    const linked = join(directory, "linked.txt");
    await writeFile(join(root, "managed.txt"), "synthetic fixture");
    await symlink(join(root, "managed.txt"), linked);
    await expect(store.get({ file: linked })).rejects.toThrow("outside the app repository");
    await expect(store.set({ file: join(root, "managed.txt") }, "synthetic-value")).rejects.toThrow(
      "outside the app repository",
    );
    expect(fake.calls).toEqual([]);
  }));

test("dry-run secret resolution uses a placeholder without invoking credential tools", async () => {
  const fake = fakeRunner();
  const store = createSecretStore({
    root: "/missing",
    runner: fake.runner,
    register() {},
    dryRun: true,
    env: { SYNTHETIC_KEY: "synthetic-env-value" },
  });
  expect(await store.get({ env: "SYNTHETIC_KEY" })).toBe("<dry-run-secret>");
  expect(await store.get({ file: "nonexistent.txt" })).toBe("<dry-run-secret>");
  expect(await store.get({ keychain: { service: "sample", account: "account" } })).toBe(
    "<dry-run-secret>",
  );
  expect(await store.get({ op: "op://test/item/field" })).toBe("<dry-run-secret>");
  expect(fake.calls).toEqual([]);
});

test("dry-run secret writes do not invoke Keychain or perform a read-back", async () => {
  const fake = fakeRunner();
  const store = createSecretStore({
    root: "/missing",
    runner: fake.runner,
    register() {},
    dryRun: true,
  });
  await store.set({ keychain: { service: "sample", account: "account" } }, "synthetic-value");
  await store.set({ file: "nonexistent.txt" }, "synthetic-value");
  expect(fake.calls).toEqual([]);
});
