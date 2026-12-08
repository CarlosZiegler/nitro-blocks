import { expect, test } from "bun:test";
import { parseCliArgs } from "../../src/core/args.ts";

test("submit and release accept a Play track and staged rollout for Android", () => {
  expect(
    parseCliArgs(["submit", "--platform", "android", "--track", "production", "--rollout", "10"]),
  ).toMatchObject({ command: "submit", platform: "android", track: "production", rollout: 10 });
  expect(parseCliArgs(["release", "--platform", "all", "--rollout", "100"])).toMatchObject({
    platform: "all",
    rollout: 100,
  });
  expect(() => parseCliArgs(["submit", "--platform", "ios", "--track", "beta"])).toThrow(
    "apply to Android submissions",
  );
  expect(() => parseCliArgs(["submit", "--platform", "android", "--track", "qa"])).toThrow(
    "Pass --track internal, alpha, beta, or production.",
  );
  expect(() => parseCliArgs(["submit", "--platform", "android", "--rollout", "0"])).toThrow(
    "from 1 to 100",
  );
  expect(() =>
    parseCliArgs(["release", "--platform", "all", "--track", "internal", "--rollout", "50"]),
  ).toThrow("The internal track has no staged rollout.");
  expect(() => parseCliArgs(["build", "--platform", "android", "--rollout", "5"])).toThrow(
    "--rollout is available for submit, release and update.",
  );
  expect(() => parseCliArgs(["build", "--platform", "android", "--track", "beta"])).toThrow(
    "--track is available for submit and release.",
  );
  // update keeps its own rollout semantics, where 0 pauses a channel.
  expect(
    parseCliArgs(["update", "--platform", "ios", "--channel", "production", "--rollout", "0"]),
  ).toMatchObject({ rollout: 0 });
});

test("credentials accepts --repair only for iOS", () => {
  expect(parseCliArgs(["credentials", "--platform", "ios", "--repair", "--yes"])).toMatchObject({
    repair: true,
    yes: true,
  });
  expect(() => parseCliArgs(["credentials", "--platform", "android", "--repair"])).toThrow(
    "--repair is available for credentials --platform ios.",
  );
});

test("alternate configs are rejected for commands that edit local configuration", () => {
  const config = ["--config", "alt config.json"];
  for (const command of [
    ["init"],
    ["credentials", "--platform", "android"],
    ["version", "--set", "2.3.4"],
    ["version", "--build", "42"],
  ]) {
    expect(() => parseCliArgs([...command, ...config])).toThrow("--config is unavailable");
  }
  expect(parseCliArgs(["version", ...config]).configPath).toBe("alt config.json");
  expect(parseCliArgs(["credentials", "--platform", "ios", ...config]).configPath).toBe("alt config.json");
});

test("devices lists by default and validates registration flags", () => {
  expect(parseCliArgs(["devices"])).toMatchObject({
    command: "devices",
    platform: "ios",
    devicesAction: "list",
  });
  expect(
    parseCliArgs(["devices", "add", "--name", "QA", "--udid", "00008110-001A2B3C4D5E6F70"]),
  ).toMatchObject({ devicesAction: "add", deviceName: "QA", udid: "00008110-001A2B3C4D5E6F70" });
  expect(
    parseCliArgs(["devices", "add", "--via-url", "--listen", "0.0.0.0:8080"]),
  ).toMatchObject({ viaUrl: true, listen: "0.0.0.0:8080" });
  expect(() => parseCliArgs(["devices", "add", "--name", "QA"])).toThrow("--udid");
  expect(() => parseCliArgs(["devices", "add", "--name", "QA", "--udid", "nope"])).toThrow(
    "UDID",
  );
  expect(() => parseCliArgs(["devices", "add", "--via-url", "--public-url", "http://x"])).toThrow(
    "https",
  );
  expect(() => parseCliArgs(["devices", "list", "--name", "QA"])).toThrow("devices add");
  expect(() => parseCliArgs(["devices", "remove"])).toThrow("devices list or devices add");
  expect(() => parseCliArgs(["devices", "--platform", "android"])).toThrow("Android internal builds");
  expect(() => parseCliArgs(["build", "--platform", "ios", "--udid", "x"])).toThrow(
    "available for devices",
  );
  expect(() => parseCliArgs(["devices", "--skip-wait"])).toThrow("--skip-wait");
  expect(() => parseCliArgs(["build", "extra", "--platform", "ios"])).toThrow("Pass one");
});

test("--help with a subcommand shows help instead of a usage error", () => {
  for (const argv of [
    ["devices", "add", "--help"],
    ["devices", "list", "-h"],
    ["devices", "--help"],
    ["submit", "--help"],
  ]) {
    expect(parseCliArgs(argv).command).toBe("help");
  }
  expect(() => parseCliArgs(["build", "extra", "--help"])).toThrow("Pass one nitro-ship command.");
});

test("--rollout is valid only with the beta and production tracks", () => {
  for (const track of ["internal", "alpha"]) {
    for (const rollout of ["10", "100"]) {
      expect(() =>
        parseCliArgs(["submit", "--platform", "android", "--track", track, "--rollout", rollout]),
      ).toThrow(`The ${track} track has no staged rollout.`);
    }
  }
  for (const track of ["beta", "production"]) {
    expect(
      parseCliArgs(["submit", "--platform", "android", "--track", track, "--rollout", "100"]),
    ).toMatchObject({ track, rollout: 100 });
  }
});
