import { Children, isValidElement, type ReactNode } from "react";
import { ScrollView, ScrollViewContent, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { useTheme } from "nitro-blocks/theme";
import { launch } from "../launch";
import { sweepSection } from "../tour/interactions";
import { CONTROL_BAR_CLEARANCE } from "./ControlBar";
import { DemoIntro } from "./DemoIntro";
import { useKeyboardCover } from "./keyboard";

/**
 * The scrolling page of one component screen: the component's intro, then its sections with the
 * standard rhythm. See `demos/CONVENTIONS.md`.
 */
export function DemoPage({ children }: { children: ReactNode }) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  // While a keyboard is docked, the page ends above it and the control bar steps aside, so the
  // focused field and the section's last action can scroll into view.
  const keyboard = useKeyboardCover();
  if (launch.present) {
    const featured = Children.toArray(children).find(
      (section) => isValidElement<{ featured?: boolean }>(section) && section.props.featured,
    );
    return (
      <View
        layout={{
          flex: 1,
          justifyContent: "center",
          paddingHorizontal: tokens.spacing.gutter,
          paddingVertical: Math.max(insets.top, insets.bottom),
        }}
        style={{ background: tokens.colors.background }}
      >
        {featured}
      </View>
    );
  }
  // Start a recording at the section demonstrating the requested interaction.
  let sections = children;
  const sectionName = launch.tour === "sweep" && launch.route
    ? sweepSection(launch.route)
    : launch.tour === "interaction" ? launch.section : undefined;
  if (sectionName) {
    const all = Children.toArray(children);
    const start = all.findIndex(
      (section) =>
        isValidElement<{ title?: string }>(section) && section.props.title === sectionName,
    );
    if (start >= 0) sections = launch.route === "scroll-shadow" ? [all[start]] : all.slice(start);
  }
  return (
    <ScrollView
      layout={{ flex: 1, marginBottom: keyboard }}
      style={{ background: tokens.colors.background }}
      contentInsetAdjustmentBehavior="automatic"
    >
      <ScrollViewContent
        layout={{
          paddingHorizontal: tokens.spacing.gutter,
          paddingTop: tokens.spacing.lg,
          paddingBottom: keyboard > 0 ? tokens.spacing.lg : insets.bottom + CONTROL_BAR_CLEARANCE,
          gap: tokens.spacing.xxxl,
        }}
      >
        <DemoIntro />
        {sections}
      </ScrollViewContent>
    </ScrollView>
  );
}
