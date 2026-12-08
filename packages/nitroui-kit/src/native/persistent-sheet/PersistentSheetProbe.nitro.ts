import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/PersistentSheetProbe";

export interface PersistentSheetSample {
  /** Visible panel height. */
  height: number;
  /** Detent the sheet rests at or is moving to. */
  index: number;
  /** Whether a spring is still running. */
  moving: boolean;
}

export interface SheetFollowerSample {
  translation: number;
  opacity: number;
  interactive: boolean;
}

/** Debug-build hooks that drive and read a mounted sheet the way a finger would. */
@iOS({ language: "swift", implementation: { className: "HybridPersistentSheetProbe" } })
@Android({ language: "kotlin", implementation: { className: "HybridPersistentSheetProbe" } })
export declare class PersistentSheetProbe extends HybridObject {
  public constructor();
  /** Reads the sheet whose accessibility label matches. */
  sample(label: string): PersistentSheetSample | undefined;
  /**
   * Drags the sheet by these cumulative vertical offsets (points, positive = down), starting at the
   * panel's top edge or, with `fromList`, inside the scroll view, then lifts with `velocity`
   * (points per second, positive = down). Returns false when the sheet is missing.
   */
  drag(label: string, offsets: number[], velocity: number, fromList: boolean): boolean;
  /** Scroll offset of the vertical scroll view inside the sheet. */
  listOffset(label: string): number;
  /** Sets the scroll offset of the vertical scroll view inside the sheet. */
  setListOffset(label: string, offset: number): void;
  /** Reads the first follower of the sheet with the given effect. */
  follower(label: string, effect: string): SheetFollowerSample | undefined;
  /** Whether a touch this far above the panel's top edge reaches the content behind it. */
  passesThrough(label: string, above: number): boolean;
  /** Runs the panel's accessibility escape. */
  escape(label: string): boolean;
  /** Runs the handle's accessibility increment, decrement or activate. */
  adjustHandle(label: string, action: string): boolean;
  /** Taps the scrim of the sheet. */
  tapScrim(label: string): boolean;
}
