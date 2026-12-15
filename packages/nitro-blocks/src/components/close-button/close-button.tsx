import { useMemo, type ComponentProps, type ReactNode } from "react";
import type { SharedViewProps } from "nitro-ui-renderer";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import { useTheme } from "../../theme";
import type { ButtonControl } from "../button/use-button";
import { IconButton, IconButtonView } from "../icon-button/icon-button";
import type { IconButtonSize } from "../icon-button/styles";
import {
  closeButtonMaterial,
  closeButtonStyles,
  type CloseButtonStyles,
  type CloseButtonVariant,
} from "./styles";

export type CloseButtonProps = Pick<SharedViewProps, "layout"> &
  ButtonControl & {
    hint?: string;
    /** Defaults to `glass`, the iOS 26 close button over sheets and media. */
    variant?: CloseButtonVariant;
    size?: IconButtonSize;
    /** Spoken after the name while busy. */
    busyLabel?: string;
    /** Image used on Android, where SF Symbols are not available. */
    iconFallback?: ImageLoader;
    styles?: CloseButtonStyles;
    /** Custom anatomy, e.g. `CloseButton.Icon` with `CloseButton.BusyIndicator`. */
    children?: ReactNode;
  };

/** The standard dismiss control: an `xmark` IconButton whose localized `label` is its name. */
function Root({ variant = "glass", children, ...props }: CloseButtonProps) {
  const { tokens } = useTheme();
  const material = useMemo(() => closeButtonMaterial(tokens.colors, variant), [tokens, variant]);
  const preset = {
    component: "CloseButton",
    variant,
    defaults: closeButtonStyles,
    material,
    feedback: "scale",
  } as const;
  return children == null ? (
    <IconButtonView {...preset} icon="xmark" {...props} />
  ) : (
    <IconButtonView {...preset} {...props}>
      {children}
    </IconButtonView>
  );
}

/** The `xmark` glyph. Pass another glyph only for a dismiss that is not a close. */
function Icon({ children = "xmark", ...props }: ComponentProps<typeof IconButton.Icon>) {
  return <IconButton.Icon {...props}>{children}</IconButton.Icon>;
}

export const CloseButton = { Root, Icon, BusyIndicator: IconButton.BusyIndicator };
