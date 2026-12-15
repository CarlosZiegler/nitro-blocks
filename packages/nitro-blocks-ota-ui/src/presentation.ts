import type { OtaUpdateLabels } from "./label-types";
import type { OtaUpdateState } from "./machine";

type LabeledUpdate = OtaUpdateState & { labels: OtaUpdateLabels };

export function statusText({ labels, phase, update, status, restriction, critical }: LabeledUpdate) {
  if (restriction) return labels.restrictions[restriction];
  if (status?.enabled === false) return labels.disabled;
  if (critical && phase === "available") return labels.critical;
  if (update?.rollbackTo && (phase === "available" || phase === "ready")) {
    return labels.rollback?.[phase] ?? labels.states[phase];
  }
  return labels.states[phase];
}

export function statusIcon({ phase, update, critical, restriction }: OtaUpdateState) {
  if (phase === "error") return { symbol: "exclamationmark.octagon.fill", tint: "danger" } as const;
  if (update?.rollbackTo) return { symbol: "arrow.counterclockwise", tint: "warning" } as const;
  if (critical || restriction) return { symbol: "exclamationmark.triangle.fill", tint: "warning" } as const;
  if (phase === "ready" || phase === "upToDate") {
    return { symbol: "checkmark.circle.fill", tint: "success" } as const;
  }
  return { symbol: "square.and.arrow.down", tint: "accent" } as const;
}

export function rollbackNotice({ labels, update }: LabeledUpdate) {
  return update?.rollbackTo ? labels.rollback?.description : undefined;
}
