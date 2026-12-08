import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Haptics";

@iOS({ language: "swift", implementation: { className: "HybridHaptics" } })
@Android({ language: "kotlin", implementation: { className: "HybridHaptics" } })
export declare class Haptics extends HybridObject {
  public constructor();
  impact(style: string): void;
  /** A tick for a changed selection: a segment, a stepper value, a picker row. */
  selection(): void;
  /** The outcome of a task: `success`, `warning` or `error`. */
  notify(type: string): void;
}
