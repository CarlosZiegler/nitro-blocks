import type { PlatformProvider } from "../core/types.ts";
import { nextBuildNumber, submitIos } from "./asc.ts";
import { credentials } from "./auth.ts";
import { buildIos } from "./build.ts";
import { addDevice, listDevices } from "./devices.ts";
import { doctorIos } from "./doctor.ts";

export const iosProvider = {
  platform: "ios",
  doctor: doctorIos,
  credentials,
  nextBuildNumber,
  build: buildIos,
  submit: submitIos,
  devices: (ctx, request) => (request.action === "add" ? addDevice(ctx, request) : listDevices(ctx)),
} satisfies PlatformProvider;
