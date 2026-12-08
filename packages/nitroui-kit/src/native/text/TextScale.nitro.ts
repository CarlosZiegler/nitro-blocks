import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/TextScale";

/**
 * The person's text size setting. iOS scales each Apple text style by its own curve, so the theme
 * asks per style. Android returns 1: its text sizes are in sp, which already follow the font scale.
 */
@iOS({ language: "swift", implementation: { className: "HybridTextScale" } })
@Android({ language: "kotlin", implementation: { className: "HybridTextScale" } })
export declare class TextScale extends HybridObject {
  public constructor();
  /** How much the setting scales `textStyle`, an Apple text style name such as `body` or `caption1`. */
  factor(textStyle: string): number;
  /** Calls `onChange` after the setting changed. Returns the function that stops observing. */
  observe(onChange: () => void): () => void;
}
