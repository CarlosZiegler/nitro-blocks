import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/FintechClipboard";

@iOS({ language: "swift", implementation: { className: "HybridFintechClipboard" } })
@Android({ language: "kotlin", implementation: { className: "HybridFintechClipboard" } })
export declare class FintechClipboard extends HybridObject {
  public constructor();
  copy(label: string, value: string): boolean;
}
