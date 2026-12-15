import { NitroOta } from "nitro-blocks-ota";
import { describe, expect, fn, it } from "nitro-ui-harness";

describe("NitroOTA in the Debug runtime", () => {
  it("reports an unconfigured process and leaves the embedded launch untouched", async () => {
    const ota = new NitroOta();
    expect(ota.getStatus()).toMatchObject({ enabled: false, sequence: 0 });
    expect(ota.getStatus().launchUpdateId).toBeUndefined();
    await expect(ota.check()).resolves.toBeUndefined();
    await expect(ota.downloadAndStage()).resolves.toBeUndefined();
    expect(ota.markReady("019ae9d9-a000-7000-8000-000000000001")).toBe(false);
    expect(ota.applyNow()).toBe(false);
  });

  it("gives each native event subscription its own handle", async () => {
    const ota = new NitroOta();
    const listener = fn();
    const first = ota.addListener(listener);
    const second = ota.addListener(listener);
    expect(first).not.toBe(second);
    ota.removeListener(first);
    ota.removeListener(first);
    ota.removeListener(second);
    await ota.check();
    expect(listener).not.toHaveBeenCalled();
  });
});
