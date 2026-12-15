import { ExampleSupport } from "app-examplesupport";
import { NitroObserve, installErrorHandler } from "nitro-blocks-observe";
import { Platform } from "nitro-ui-core";
import { ota } from "./ota";

/** Crash capture for the whole app: render failures, timers and unhandled rejections. */
export const observe = new NitroObserve();
installErrorHandler(observe);

const support = new ExampleSupport();

/**
 * Crash lab for the Nitro Cloud crash proof, driven by a launch argument:
 * `-exampleCrash js-launch | js-render | js-timer | native | native-signal | ota-reload`
 * (Android: `adb shell am start … --es exampleCrash native`). Without it nothing happens.
 */
export const crashLab = support.launchArgument("exampleCrash");

/** Throws while the bundle evaluates, before the root is registered: a launch failure. */
export function crashDuringLaunch(): void {
  if (crashLab === "js-launch") throw new Error("Crash lab: launch failure before registerApp");
}

/** Schedules the crashes that need a running app. */
export function scheduleCrash(): void {
  if (crashLab === "js-timer") {
    setTimeout(() => {
      throw new RangeError("Crash lab: error in a timer");
    }, 1500);
  }
  if (crashLab === "ota-reload") {
    if (ota.getStatus().launchUpdateId) {
      // The runtime started by the in-process reload: its error belongs to the update it runs.
      setTimeout(() => {
        throw new RangeError("Crash lab: error after an in-process reload");
      }, 1500);
    } else {
      // Stage the published update, then apply it in this process like "Restart now".
      ota.check().then(() => ota.downloadAndStage()).catch(() => {});
      const timer = setInterval(() => {
        if (ota.applyNow()) clearInterval(timer);
      }, 500);
    }
  }
  if (crashLab === "native" || crashLab === "native-signal") {
    // After the first screen, so the session and its bundle are on disk before the process dies.
    const kind = crashLab === "native-signal" ? "signal" : Platform.OS === "ios" ? "swift" : "jvm";
    setTimeout(() => support.crashNatively(kind), 2500);
  }
}

/** A render that always fails: NitroUI reports it as uncaught and unmounts the app. */
export function CrashingScreen(): never {
  throw new TypeError("Crash lab: render failure in CrashingScreen");
}
