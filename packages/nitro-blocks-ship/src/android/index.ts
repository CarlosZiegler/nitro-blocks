import type { PlatformProvider } from "../core/types.ts";
import { buildAndroid } from "./build.ts";
import { credentialsAndroid } from "./credentials.ts";
import { doctorAndroid } from "./doctor.ts";
import { nextAndroidBuildNumber, submitAndroid } from "./release.ts";

export const androidProvider: PlatformProvider = {
  platform: "android",
  doctor: doctorAndroid,
  credentials: credentialsAndroid,
  nextBuildNumber: nextAndroidBuildNumber,
  build: buildAndroid,
  submit: submitAndroid,
};
