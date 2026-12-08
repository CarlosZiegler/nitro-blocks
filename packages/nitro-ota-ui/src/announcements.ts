import type { OtaUpdateLabels } from "./label-types";
import type { OtaPhase, OtaUiEvent } from "./machine";

export function manualCheckAnnouncement(
  event: OtaUiEvent,
  phase: OtaPhase,
  labels: OtaUpdateLabels,
): string | undefined {
  if (event.action !== "check" || (event.reason !== "manual" && event.reason !== "retry")) return;
  if (event.outcome === "failed") return labels.states.error;
  if (event.outcome === "deferred" && event.restriction)
    return labels.restrictions[event.restriction];
  if (event.outcome === "succeeded" && phase === "upToDate") return labels.states.upToDate;
}
