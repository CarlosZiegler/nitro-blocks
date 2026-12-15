import { memo, useMemo, type ReactNode } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import { MaterialView, type MaterialViewProps } from "../material";
import type { NativePartStyle } from "../../parts";
import { fieldGlassInteraction, type FieldSize } from "./field-styles";

type Layout = NonNullable<SharedViewProps["layout"]>;

/** Padding belongs to the native editor, so the whole field focuses it. */
export function splitFieldPadding({
  padding, paddingHorizontal, paddingVertical, paddingTop, paddingBottom, paddingLeft, paddingRight, ...frame
}: Layout) {
  return { frame, inset: { padding, paddingHorizontal, paddingVertical, paddingTop, paddingBottom, paddingLeft, paddingRight } };
}

export function useInsetFieldAppearance({ layout, style, text }: NativePartStyle) {
  return useMemo(() => {
    const { frame, inset } = splitFieldPadding(layout ?? {});
    return {
      chrome: { layout: frame, style },
      editor: { layout: { ...inset, flex: 1, alignSelf: "stretch" } as const, text },
    };
  }, [layout, style, text]);
}

export const FieldChrome = memo(function FieldChrome({
  appearance, size, materialFallback, disabled = false, children,
}: {
  appearance: NativePartStyle;
  size: FieldSize;
  materialFallback?: MaterialViewProps["fallback"];
  disabled?: boolean;
  children: ReactNode;
}) {
  const { borderWidth, ...layout } = appearance.layout ?? {};
  const inset = size === "sm" ? 4 : 0;
  const { opacity, ...style } = appearance.style ?? {};
  const surface = { position: "absolute", top: inset, bottom: inset, left: 0, right: 0, borderWidth } as const;
  const minHeight = typeof layout.minHeight === "number" ? Math.max(44, layout.minHeight) : layout.minHeight ?? 44;
  return (
    <View layout={{ ...layout, minHeight }} style={{ opacity }}>
      {materialFallback ? (
        <MaterialView {...fieldGlassInteraction(disabled)} layout={surface} style={style} fallback={materialFallback} />
      ) : (
        <View isUserInteractionEnabled={false} layout={surface} style={style} />
      )}
      {children}
    </View>
  );
});
