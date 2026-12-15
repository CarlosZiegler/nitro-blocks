import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { networkInterfaces } from "node:os";
import { addDevice, lanAddress, registrationListen } from "../../src/ios/devices.ts";
import { iosProvider } from "../../src/ios/index.ts";
import { signingReport } from "../../src/ios/signing.ts";
import { expectKeyByPath, FakeRunner, fixture, ok, type Invocation } from "./fixtures.ts";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "nitro-ship-ios-signing-test-"));
});

afterEach(async () => {
  await rm(root, { force: true, recursive: true });
});

const now = Date.parse("2026-12-03T00:00:00Z");
const bundle = "com.example.nitroui";

const certificates = {
  data: [
    {
      id: "CERT_OK",
      attributes: {
        certificateType: "IOS_DISTRIBUTION",
        displayName: "Team",
        expirationDate: "2027-10-02T00:00:00Z",
      },
    },
    {
      id: "CERT_SOON",
      attributes: {
        certificateType: "DISTRIBUTION",
        displayName: "Team",
        expirationDate: "2026-12-20T00:00:00Z",
      },
    },
  ],
};

function profile(id: string, type: string, state: string, expires: string, certificate: string, bundleId = "B_APP") {
  return {
    id,
    attributes: { name: id, profileType: type, profileState: state, expirationDate: expires },
    relationships: {
      bundleId: { data: { type: "bundleIds", id: bundleId } },
      certificates: { data: [{ type: "certificates", id: certificate }] },
    },
  };
}

const profiles = {
  data: [
    profile("P_STORE", "IOS_APP_STORE", "ACTIVE", "2027-10-02T00:00:00Z", "CERT_OK"),
    profile("P_INVALID", "IOS_APP_ADHOC", "INVALID", "2027-10-02T00:00:00Z", "CERT_OK"),
    profile("P_EXPIRED", "IOS_APP_STORE", "ACTIVE", "2026-10-01T00:00:00Z", "CERT_OK"),
    profile("P_REVOKED", "IOS_APP_ADHOC", "ACTIVE", "2027-10-02T00:00:00Z", "CERT_GONE"),
    profile("P_OTHER_APP", "IOS_APP_STORE", "INVALID", "2027-10-02T00:00:00Z", "CERT_OK", "B_OTHER"),
  ],
  included: [
    { type: "bundleIds", id: "B_APP", attributes: { identifier: bundle } },
    { type: "bundleIds", id: "B_OTHER", attributes: { identifier: "dev.example.other" } },
  ],
};

const devices = {
  data: [
    { id: "D1", attributes: { name: "Phone", udid: "00008110-001A2B3C4D5E6F70", deviceClass: "IPHONE", status: "ENABLED" } },
    { id: "D2", attributes: { name: "Old", udid: "a".repeat(40), deviceClass: "IPAD", status: "DISABLED" } },
  ],
};

function appleApi({ args }: Invocation) {
  if (args[0] === "certificates") return ok(JSON.stringify(certificates));
  if (args[0] === "profiles" && args[1] === "list") return ok(JSON.stringify(profiles));
  if (args[0] === "devices" && args[1] === "list") {
    return ok(JSON.stringify(args.includes("ENABLED") ? { data: [devices.data[0]] } : devices));
  }
  if (args[0] === "devices" && args[1] === "register" && args.includes("--via-url")) {
    return ok(JSON.stringify({ devices: [{ name: "QA iPhone", udid: "00008110-001A2B3C4D5E6F70" }] }));
  }
  return ok("{}");
}

function ascArgs(runner: FakeRunner): string[][] {
  return runner.calls.filter(({ command }) => command === "asc").map(({ args }) => args);
}

test("reports certificates, the app's stale profiles and enabled devices without changing anything", async () => {
  const runner = new FakeRunner(appleApi);
  const ctx = fixture(root, runner);
  const report = await signingReport(ctx, { now });
  expect(report.certificates.map(({ id, daysLeft }) => [id, daysLeft])).toEqual([
    ["CERT_OK", 303],
    ["CERT_SOON", 17],
  ]);
  expect(report.profiles.map(({ id, stale }) => [id, stale])).toEqual([
    ["P_STORE", undefined],
    ["P_INVALID", "invalid"],
    ["P_EXPIRED", "expired"],
    ["P_REVOKED", "no current distribution certificate"],
  ]);
  expect(report.devices).toBe(1);
  expect(report.removed).toEqual([]);
  expect(report.warnings).toContain("Distribution certificate Team (CERT_SOON) expires in 17 days.");
  expect(ascArgs(runner)).toEqual([
    ["certificates", "list", "--certificate-type", "DISTRIBUTION,IOS_DISTRIBUTION", "--paginate", "--output", "json"],
    ["profiles", "list", "--include", "bundleId,certificates", "--paginate", "--output", "json"],
    ["devices", "list", "--platform", "IOS", "--status", "ENABLED", "--paginate", "--output", "json"],
  ]);
  // The .p8 reaches asc as a 0600 file path, never as a value in argv or the environment.
  for (const call of runner.calls) expectKeyByPath(call);
});

test("repair lists stale profiles and deletes only this app's profiles with --yes", async () => {
  const runner = new FakeRunner(appleApi);
  const ctx = fixture(root, runner);
  await signingReport(ctx, { now, repair: true });
  expect(ascArgs(runner).some((args) => args[1] === "delete")).toBe(false);

  runner.calls.length = 0;
  const report = await signingReport(ctx, { now, repair: true, yes: true });
  expect(report.removed).toEqual(["P_INVALID", "P_EXPIRED", "P_REVOKED"]);
  expect(ascArgs(runner).filter((args) => args[1] === "delete")).toEqual([
    ["profiles", "delete", "--id", "P_INVALID", "--confirm", "--output", "json"],
    ["profiles", "delete", "--id", "P_EXPIRED", "--confirm", "--output", "json"],
    ["profiles", "delete", "--id", "P_REVOKED", "--confirm", "--output", "json"],
  ]);
  // Certificates are never revoked.
  expect(ascArgs(runner).some((args) => args[0] === "certificates" && args[1] !== "list")).toBe(false);
});

test("credentials returns the report, warns on a failed read and skips individual keys", async () => {
  const runner = new FakeRunner(appleApi);
  const ctx = fixture(root, runner);
  expect(await iosProvider.credentials(ctx, { interactive: false })).toMatchObject({ devices: 1 });

  const warnings: string[] = [];
  const failing = fixture(root, new FakeRunner(() => ({ code: 1, stdout: "", stderr: "" })));
  failing.log = { ...failing.log, warn: (message) => warnings.push(message) };
  expect(await iosProvider.credentials(failing, { interactive: false })).toBeUndefined();
  expect(warnings[0]).toContain("Could not read signing assets");
  await expect(iosProvider.credentials(failing, { interactive: false, repair: true })).rejects.toThrow(
    "asc exited with code 1",
  );

  const individual = fixture(root, new FakeRunner(appleApi));
  individual.ios = {
    ...individual.ios!,
    appStoreConnect: { apiKey: { keyId: "KEY1234567", privateKey: { env: "KEY" } } },
  };
  expect(await iosProvider.credentials(individual, { interactive: false })).toBeUndefined();
  await expect(
    iosProvider.credentials(individual, { interactive: false, repair: true }),
  ).rejects.toThrow("Individual API keys cannot read provisioning resources");
});

test("a dry run plans the read-only listings without reading the key", async () => {
  const runner = new FakeRunner(() => ok(""));
  const ctx = fixture(root, runner);
  ctx.dryRun = true;
  const report = await signingReport(ctx, { now, repair: true, yes: true });
  expect(report).toMatchObject({ certificates: [], profiles: [], devices: 0, removed: [], warnings: [] });
  expect(ascArgs(runner).map((args) => args.slice(0, 2))).toEqual([
    ["certificates", "list"],
    ["profiles", "list"],
    ["devices", "list"],
  ]);
  expect((ctx.secrets as unknown as { reads: unknown[] }).reads).toEqual([]);
});

test("devices lists registrations and registers by UDID or through a registration URL", async () => {
  const runner = new FakeRunner(appleApi);
  const ctx = fixture(root, runner);
  const listed = await iosProvider.devices(ctx, { action: "list" });
  expect(listed).toEqual([
    { id: "D1", name: "Phone", udid: "00008110-001A2B3C4D5E6F70", deviceClass: "IPHONE", status: "ENABLED" },
    { id: "D2", name: "Old", udid: "a".repeat(40), deviceClass: "IPAD", status: "DISABLED" },
  ]);

  runner.calls.length = 0;
  await iosProvider.devices(ctx, { action: "add", name: "QA iPhone", udid: "00008110-001A2B3C4D5E6F70" });
  await iosProvider.devices(ctx, {
    action: "add",
    viaUrl: true,
    listen: "127.0.0.1:8080",
    publicUrl: "https://devices.example.test",
  });
  expect(ascArgs(runner)).toEqual([
    ["devices", "register", "--name", "QA iPhone", "--udid", "00008110-001A2B3C4D5E6F70", "--platform", "IOS", "--output", "json"],
    [
      "devices", "register", "--via-url", "--confirm", "--max-devices", "1",
      "--listen", "127.0.0.1:8080", "--public-url", "https://devices.example.test", "--output", "json",
    ],
  ]);
  // The registration URL and QR code stream to the terminal.
  expect(runner.calls[0].options?.quiet).toBe(true);
  expect(runner.calls[1].options?.quiet).toBe(false);
  expectKeyByPath(runner.calls[1]);
});

type Interfaces = ReturnType<typeof networkInterfaces>;

function nic(address: string, internal = false) {
  return { address, family: "IPv4", internal, netmask: "255.255.255.0", mac: "00:00:00:00:00:00", cidr: null };
}

const lan = {
  lo0: [nic("127.0.0.1", true)],
  utun4: [nic("100.64.0.7")],
  en0: [nic("192.168.1.20")],
} as unknown as Interfaces;

test("the registration URL uses this Mac's LAN address, never a wildcard or loopback host", () => {
  expect(lanAddress(lan)).toBe("192.168.1.20");
  expect(lanAddress({ lo0: [nic("127.0.0.1", true)] } as unknown as Interfaces)).toBeUndefined();
  expect(registrationListen({}, lan)).toBe("192.168.1.20:8080");
  for (const host of ["0.0.0.0", "[::]", "::", "127.0.0.1", "localhost", "[::1]"]) {
    expect(registrationListen({ listen: `${host}:9000` }, lan)).toBe("192.168.1.20:9000");
  }
  expect(registrationListen({ listen: "10.0.0.5:8080" }, lan)).toBe("10.0.0.5:8080");
  // A tunnel forwards to whatever --listen says; the QR code uses --public-url.
  expect(
    registrationListen({ listen: "127.0.0.1:8080", publicUrl: "https://devices.example.test" }, lan),
  ).toBe("127.0.0.1:8080");
  expect(registrationListen({ publicUrl: "https://devices.example.test" }, lan)).toBeUndefined();
  expect(() => registrationListen({ listen: "0.0.0.0:8080" }, {} as Interfaces)).toThrow(
    "Cannot find this Mac's local network address",
  );
});

test("devices add --via-url listens on the LAN address by default", async () => {
  const runner = new FakeRunner(appleApi);
  expect(await addDevice(fixture(root, runner), { action: "add", viaUrl: true }, lan)).toEqual({
    registered: true,
  });
  expect(ascArgs(runner)).toEqual([
    [
      "devices", "register", "--via-url", "--confirm", "--max-devices", "1",
      "--listen", "192.168.1.20:8080", "--output", "json",
    ],
  ]);
});

test("devices add --via-url fails when the session ends without a registered device", async () => {
  for (const stdout of [
    JSON.stringify({ devices: [] }),
    // --stream receipt lines precede the final summary.
    `${JSON.stringify({ event: "waiting" })}\n${JSON.stringify({ devices: [] })}`,
    "",
    "not json",
  ]) {
    // asc exits 0 when --ttl expires without a device.
    const runner = new FakeRunner(({ args }) => (args[1] === "register" ? ok(stdout) : appleApi({ args } as Invocation)));
    await expect(
      addDevice(fixture(root, runner), { action: "add", viaUrl: true, listen: "0.0.0.0:8080" }, lan),
    ).rejects.toThrow("No device was registered");
  }
  const streamed = new FakeRunner(() =>
    ok(`${JSON.stringify({ event: "device" })}\n${JSON.stringify({ devices: [{ udid: "x" }] })}`),
  );
  expect(await addDevice(fixture(root, streamed), { action: "add", viaUrl: true }, lan)).toEqual({
    registered: true,
  });
});

test("devices in a dry run plan the asc calls without registering anything", async () => {
  const runner = new FakeRunner(() => ok(""));
  const ctx = { ...fixture(root, runner), dryRun: true };
  expect(await iosProvider.devices!(ctx, { action: "list" })).toEqual([]);
  expect(await addDevice(ctx, { action: "add", viaUrl: true }, lan)).toEqual({ registered: false });
  expect(
    await iosProvider.devices!(ctx, { action: "add", name: "QA iPhone", udid: "00008110-001A2B3C4D5E6F70" }),
  ).toEqual({ registered: false });
  expect(ascArgs(runner).map((args) => args.slice(0, 3))).toEqual([
    ["devices", "list", "--platform"],
    ["devices", "register", "--via-url"],
    ["devices", "register", "--name"],
  ]);
});

test("a profile without a complete certificate relationship is unknown and never deleted", async () => {
  const noRelationship = profile("P_NO_REL", "IOS_APP_STORE", "ACTIVE", "2027-10-02T00:00:00Z", "CERT_GONE");
  delete (noRelationship.relationships as Record<string, unknown>).certificates;
  const truncated = profile("P_TRUNCATED", "IOS_APP_ADHOC", "ACTIVE", "2027-10-02T00:00:00Z", "CERT_GONE");
  Object.assign(truncated.relationships.certificates, { meta: { paging: { total: 3 } } });
  const runner = new FakeRunner((invocation) =>
    invocation.args[0] === "profiles" && invocation.args[1] === "list"
      ? ok(JSON.stringify({ data: [noRelationship, truncated], included: profiles.included }))
      : appleApi(invocation),
  );
  const report = await signingReport(fixture(root, runner), { now, repair: true, yes: true });
  expect(report.profiles.map(({ id, stale, certificate }) => [id, stale, certificate])).toEqual([
    ["P_NO_REL", undefined, "unknown"],
    ["P_TRUNCATED", undefined, "unknown"],
  ]);
  expect(report.removed).toEqual([]);
  expect(ascArgs(runner).some((args) => args[1] === "delete")).toBe(false);
  expect(report.warnings.some((warning) => warning.includes("unknown certificate"))).toBe(true);
});

test("an incomplete or invalid certificate list blocks every deletion", async () => {
  for (const certificateList of [
    { ...certificates, links: { next: "https://api.appstoreconnect.apple.com/v1/certificates?cursor=2" } },
    { data: [...certificates.data, { id: "CERT_BAD", attributes: { certificateType: "IOS_DISTRIBUTION" } }] },
  ]) {
    const runner = new FakeRunner((invocation) =>
      invocation.args[0] === "certificates"
        ? ok(JSON.stringify(certificateList))
        : appleApi(invocation),
    );
    const ctx = fixture(root, runner);
    // Without a complete list the revoked-certificate verdict is unknown; invalid and expired stay.
    const report = await signingReport(ctx, { now, repair: true });
    expect(report.profiles.find(({ id }) => id === "P_REVOKED")?.certificate).toBe("unknown");
    await expect(signingReport(ctx, { now, repair: true, yes: true })).rejects.toThrow(
      "no profile is deleted",
    );
    expect(ascArgs(runner).some((args) => args[1] === "delete")).toBe(false);
  }
});
