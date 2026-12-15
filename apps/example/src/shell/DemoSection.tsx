import type { ReactNode } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Semantics } from "nitro-blocks/semantics";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { launch } from "../launch";
import { Backdrop } from "./Backdrop";

const glassOnly = launch.section === "glass";

/**
 * One titled group of examples. `backdrop` places the examples over a colorful image-like
 * gradient, which is where Liquid Glass reads best. With `-exampleSection glass` only those sections
 * render, so a screenshot shows the glass examples at the top of the page.
 */
export function DemoSection({
  title,
  description,
  backdrop = false,
  children,
}: {
  title: string;
  description?: string;
  backdrop?: boolean;
  /** Select this section for the component's presentation link. */
  featured?: boolean;
  children: ReactNode;
}) {
  const { tokens } = useTheme();
  if (glassOnly && !backdrop && !launch.present) return null;
  return (
    <View layout={{ gap: tokens.spacing.md }}>
      {launch.present ? null : (
        <View layout={{ gap: tokens.spacing.xxs }}>
          <Semantics role="text" heading label={title}>
            <Text {...textStyle(tokens, "headline")}>{title}</Text>
          </Semantics>
          {description ? (
            <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{description}</Text>
          ) : null}
        </View>
      )}
      {backdrop ? (
        <Backdrop height={launch.present ? 260 : undefined}>{children}</Backdrop>
      ) : (
        <View layout={{ gap: tokens.spacing.md }}>{children}</View>
      )}
    </View>
  );
}

/** Examples side by side, wrapping onto the next line. */
export function DemoRow({
  children,
  align = "center",
}: {
  children: ReactNode;
  align?: "center" | "start";
}) {
  const { tokens } = useTheme();
  return (
    <View
      layout={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: align === "center" ? "center" : "flex-start",
        justifyContent: launch.present ? "center" : undefined,
        gap: tokens.spacing.sm,
      }}
    >
      {children}
    </View>
  );
}
