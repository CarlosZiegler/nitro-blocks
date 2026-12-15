import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/LayoutMetrics";

@iOS({ language: "swift", implementation: { className: "HybridLayoutMetrics" } })
@Android({ language: "kotlin", implementation: { className: "HybridLayoutMetrics" } })
export declare class LayoutMetrics extends HybridObject {
  public constructor();
  /** One physical pixel, in points: the thickness of a hairline separator. */
  readonly hairline: number;
}
