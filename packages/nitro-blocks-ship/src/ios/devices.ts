import { networkInterfaces } from "node:os";
import type { Context, DeviceRequest } from "../core/types.ts";
import { ascOptions, ascRunner } from "./asc.ts";
import { IosError, parseJson, record, runIos } from "./shared.ts";

export interface RegisteredDevice {
  id: string;
  name: string;
  udid: string;
  deviceClass: string;
  status: string;
}

const accessFix =
  "Check that the App Store Connect API key is a team key with Admin or App Manager access.";
const nextStep =
  "Build an internal profile, for example nitro-ship build --platform ios --profile preview. Xcode automatic signing adds registered devices to the ad hoc profile.";

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function listDevices(ctx: Context): Promise<RegisteredDevice[]> {
  const asc = await ascRunner(ctx);
  const result = await asc(
    ["devices", "list", "--platform", "IOS", "--paginate", "--output", "json"],
    accessFix,
  );
  if (ctx.dryRun) return [];
  const data = record(parseJson(result.stdout, "asc devices list"))?.data;
  if (!Array.isArray(data)) throw new IosError(`asc returned an unexpected device list. ${accessFix}`);
  const devices = data.map((entry) => {
    const device = record(entry) ?? {};
    const attributes = record(device.attributes) ?? {};
    return {
      id: text(device.id),
      name: text(attributes.name),
      udid: text(attributes.udid),
      deviceClass: text(attributes.deviceClass),
      status: text(attributes.status),
    };
  });
  for (const device of devices) {
    ctx.log.info(`${device.name} (${device.deviceClass}, ${device.status}) ${device.udid}`);
  }
  ctx.log.info(
    `${devices.filter((device) => device.status === "ENABLED").length} enabled of ${devices.length} registered iOS device(s). Apple allows 100 per device class each membership year.`,
  );
  return devices;
}

/**
 * Registers one ad hoc device. With viaUrl, asc serves a page and QR code: the device installs a
 * profile that reports its UDID, and asc registers it. Registration uses a yearly device slot.
 */
export async function addDevice(
  ctx: Context,
  request: DeviceRequest,
  interfaces: NetworkInterfaces = networkInterfaces(),
): Promise<{ registered: boolean }> {
  if (request.viaUrl) {
    const listen = registrationListen(request, interfaces);
    ctx.log.step("Open the printed URL on the iPhone or iPad, or scan the QR code, and install the profile.");
    const result = await runIos(
      ctx,
      "asc",
      [
        "devices",
        "register",
        "--via-url",
        "--confirm",
        "--max-devices",
        "1",
        ...(listen ? ["--listen", listen] : []),
        ...(request.publicUrl ? ["--public-url", request.publicUrl] : []),
        "--output",
        "json",
      ],
      `The device was not registered. ${accessFix}`,
      // Not quiet: asc prints the URL and QR code the person scans.
      { ...(await ascOptions(ctx)), quiet: false },
    );
    // asc exits 0 when the session ends without a device, so its summary decides the outcome.
    if (!ctx.dryRun && registeredDevices(result.stdout) === 0) {
      throw new IosError(
        "No device was registered before the registration session ended. Open the URL on the iPhone or iPad while it runs and install the profile, then try again.",
      );
    }
  } else {
    if (!request.name || !request.udid) {
      throw new IosError("Pass devices add --name <name> --udid <udid>, or --via-url.");
    }
    const asc = await ascRunner(ctx);
    await asc(
      [
        "devices",
        "register",
        "--name",
        request.name,
        "--udid",
        request.udid,
        "--platform",
        "IOS",
        "--output",
        "json",
      ],
      `The device was not registered. Check the UDID and the yearly device limit. ${accessFix}`,
    );
  }
  (ctx.dryRun ? ctx.log.info : ctx.log.success)(
    ctx.dryRun ? "Would register the device in the Apple Developer portal." : "Registered the device.",
  );
  ctx.log.info(nextStep);
  return { registered: !ctx.dryRun };
}

type NetworkInterfaces = ReturnType<typeof networkInterfaces>;

const registrationPort = "8080";
/** Hosts a phone cannot open: wildcards that asc prints as [::], and loopback. */
const unreachableHosts = new Set(["", "0.0.0.0", "::", "[::]", "127.0.0.1", "localhost", "::1", "[::1]"]);

function isPrivateIpv4(address: string): boolean {
  return /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address);
}

/** This Mac's address on the local network, preferring Wi-Fi/Ethernet (en*) private IPv4. */
export function lanAddress(interfaces: NetworkInterfaces = networkInterfaces()): string | undefined {
  const candidates = Object.entries(interfaces).flatMap(([name, entries]) =>
    (entries ?? [])
      .filter((entry) => entry.family === "IPv4" && !entry.internal)
      .map((entry) => ({ name, address: entry.address })),
  );
  const rank = (candidate: { name: string; address: string }) =>
    (isPrivateIpv4(candidate.address) ? 0 : 2) + (candidate.name.startsWith("en") ? 0 : 1);
  return candidates.sort((left, right) => rank(left) - rank(right))[0]?.address;
}

/**
 * The --listen address for asc. asc builds the URL and QR code from it, so a missing, wildcard
 * or loopback host becomes this Mac's LAN address. A --public-url tunnel keeps --listen as given.
 */
export function registrationListen(
  request: Pick<DeviceRequest, "listen" | "publicUrl">,
  interfaces: NetworkInterfaces = networkInterfaces(),
): string | undefined {
  if (request.publicUrl) return request.listen;
  const listen = request.listen ?? `:${registrationPort}`;
  const separator = listen.lastIndexOf(":");
  const host = listen.slice(0, separator);
  if (!unreachableHosts.has(host)) return listen;
  const address = lanAddress(interfaces);
  if (!address) {
    throw new IosError(
      "Cannot find this Mac's local network address. Connect it to the same Wi-Fi as the iPhone, pass --listen <lan-ip>:8080, or pass --public-url with a tunnel.",
    );
  }
  return `${address}:${listen.slice(separator + 1)}`;
}

/** Devices in the asc summary. The summary is the last JSON document; --stream adds receipt lines before it. */
function registeredDevices(stdout: string): number {
  const lines = stdout.trim().split(/\r?\n/);
  for (const candidate of [stdout, lines.at(-1) ?? ""]) {
    try {
      const devices = record(JSON.parse(candidate))?.devices;
      return Array.isArray(devices) ? devices.length : 0;
    } catch {
      // Try the last line next.
    }
  }
  return 0;
}
