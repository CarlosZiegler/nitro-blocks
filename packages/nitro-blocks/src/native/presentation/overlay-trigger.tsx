import { Platform } from "nitro-ui-core";
import { minTouchTarget } from "../semantics/touch-target";
import type { Ref } from "react";
import { Text } from "nitro-ui-renderer";
import type { NativePartStyle } from "../../parts";
import { textStyle, useTheme, type ResolvedThemeTokens } from "../../theme";
import { MaterialView } from "../material";
import { Semantics } from "../semantics";
import type { NativeSemanticsView } from "../semantics/NativeSemanticsView.nitro";

export function overlayButtonStyle({ tokens, state }: {
  tokens: ResolvedThemeTokens;
  state: { disabled: boolean };
}): NativePartStyle {
  return {
    layout: {
      minHeight: Math.max(minTouchTarget(Platform.OS), tokens.control.lg),
      minWidth: minTouchTarget(Platform.OS),
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: tokens.spacing.lg,
      paddingVertical: tokens.spacing.sm,
    },
    style: {
      background: tokens.colors.default,
      cornerRadius: tokens.radius.control,
      cornerCurve: "continuous",
      opacity: state.disabled ? tokens.opacity.disabled : 1,
    },
    text: textStyle(tokens, "headline", tokens.colors.defaultForeground),
  };
}

export function OverlayTrigger({ label, disabled, activate, buttonRef, resolved, material = false }: {
  label: string;
  disabled: boolean;
  activate(): void;
  buttonRef?: Ref<NativeSemanticsView>;
  resolved: NativePartStyle;
  material?: boolean;
}) {
  const { tokens } = useTheme();
  const { background, opacity, ...chrome } = resolved.style ?? {};
  return (
    <Semantics
      ref={buttonRef}
      label={label}
      role="button"
      disabled={disabled}
      onActivate={activate}
      // The same press as Button: a solid trigger scales and tints; glass dims, since its tint
      // would sit behind the material.
      pressLook={material ? "dim" : "scale"}
      layout={resolved.layout}
      style={material ? { opacity } : resolved.style}
    >
      {material && (
        <MaterialView
          isUserInteractionEnabled={false}
          layout={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
          style={chrome}
          fallback={{ background: background ?? tokens.colors.default }}
        />
      )}
      <Text isUserInteractionEnabled={false} {...resolved.text}>{label}</Text>
    </Semantics>
  );
}
