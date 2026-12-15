import { NitroOta, type OtaStatus } from "nitro-blocks-ota";
import { useEffect, useState } from "react";

/** The process's OTA client, shared by the startup hook, the About section and the update prompt. */
export const ota = new NitroOta();

/**
 * Confirms the running update once the example's settings, theme and initial navigation have
 * mounted. The update prompt in `AppUpdates` checks for, downloads and applies releases.
 */
export function useOtaStartup() {
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const { launchUpdateId } = ota.getStatus();
      if (!launchUpdateId) return;
      try {
        ota.markReady(launchUpdateId);
      } catch (error) {
        console.warn("NitroOTA could not confirm the launch", error);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);
}

/** The OTA state of this process. Debug builds report `enabled: false` and never select an update. */
export function useOtaStatus(): OtaStatus {
  const [status, setStatus] = useState(() => ota.getStatus());
  useEffect(() => {
    const subscription = ota.addListener(() => setStatus(ota.getStatus()));
    setStatus(ota.getStatus());
    return () => ota.removeListener(subscription);
  }, []);
  return status;
}
