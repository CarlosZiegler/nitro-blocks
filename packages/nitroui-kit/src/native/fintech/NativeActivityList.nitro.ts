import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeActivityList";

export interface ActivityRecord {
  id: string;
  title: string;
  subtitle: string;
  logo: string | undefined;
  logoUrl: string;
  status: string;
  amount: string;
  secondaryAmount: string;
  positive: boolean;
  cancelled: boolean;
}

export interface ActivitySectionOrder {
  id: string;
  label: string;
  rowIds: string[];
}

export interface ActivityAppearance {
  label: string;
  background: number;
  foreground: number;
  muted: number;
  surface: number;
  separator: number;
  success: number;
  warning: number;
  danger: number;
  highlightOpacity: number;
  pressRelease: number;
}

@iOS({ language: "swift", implementation: { className: "HybridNativeActivityList" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeActivityList" } })
export declare class NativeActivityList extends View {
  public constructor();
  appearance: ActivityAppearance | undefined;
  onSelect: ((id: string) => void) | undefined;
  onEndReached: (() => void) | undefined;
  updateData(
    order: ActivitySectionOrder[] | undefined,
    changes: ActivityRecord[],
    removals: string[],
  ): void;
  scrollTo(id: string, animated: boolean): boolean;
}
