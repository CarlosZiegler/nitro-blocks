import type { OtaPhase, OtaRestriction } from "./machine";
import type { ChangelogGroup } from "./release";

export interface OtaUpdateLabels {
  title: string;
  details: string;
  close: string;
  check: string;
  download: string;
  restart: string;
  restartPrompt: string;
  later: string;
  retry: string;
  critical: string;
  disabled: string;
  /** Completion after a restart handler succeeds in the current runtime. */
  installed?: string;
  /** Copy for a verified directive to return to a previous version. */
  rollback?: {
    available: string;
    ready: string;
    description: string;
    prepare?: string;
    restartPrompt?: string;
  };
  version: string;
  updateId: string;
  date: string;
  size: string;
  channel: string;
  notes: string;
  noNotes: string;
  states: Record<OtaPhase, string>;
  restrictions: Record<OtaRestriction, string>;
  groups: Record<ChangelogGroup, string>;
  formatDate(date: Date): string;
  formatSize(bytes: number): string;
  formatProgress(fraction: number): string;
}
