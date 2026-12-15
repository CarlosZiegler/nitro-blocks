import { Platform } from "nitro-ui-core";
import { ScrollView, type SharedViewProps } from "nitro-ui-renderer";
import { AndroidHorizontalScrollView } from "./horizontal-scroll";

/** Give each platform a native horizontal viewport for the same ScrollViewContent child. */
export function HorizontalScrollView({
  showsIndicator,
  layout,
  children,
}: Pick<SharedViewProps, "children" | "layout"> & { showsIndicator: boolean }) {
  const viewport = { flex: 1, overflow: "scroll", flexDirection: "row", ...layout } as const;
  if (Platform.OS === "android") {
    return (
      <AndroidHorizontalScrollView layout={viewport} showsIndicator={showsIndicator}>
        {children}
      </AndroidHorizontalScrollView>
    );
  }
  return (
    <ScrollView
      layout={viewport}
      contentInsetAdjustmentBehavior="never"
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={showsIndicator}
    >
      {children}
    </ScrollView>
  );
}
