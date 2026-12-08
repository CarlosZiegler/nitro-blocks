import { ExampleSupport } from "app-examplesupport";
import { resolveExampleRoute } from "./presentation-route";

const support = new ExampleSupport();

/**
 * Launch arguments drive screenshots and recordings without touching the screen:
 * `xcrun simctl launch <device> com.example.nitroui -exampleRoute button -exampleScheme dark -exampleGlass off`.
 * `-exampleSection glass` shows only the Liquid Glass sections (those over a backdrop) for screenshots.
 * `-exampleRoute 'nitroui://component/voice-ring?present=1'` opens a clean presentation.
 */
export const launch = {
  ...resolveExampleRoute(support.launchArgument("exampleRoute")),
  scheme: support.launchArgument("exampleScheme"),
  preset: support.launchArgument("examplePreset"),
  glass: support.launchArgument("exampleGlass"),
  tour: support.launchArgument("exampleTour"),
  screen: support.launchArgument("exampleScreen"),
  section: support.launchArgument("exampleSection"),
  /** Overrides the device language in localized screens: `-exampleLocale de`. */
  locale: support.launchArgument("exampleLocale"),
  /** `-exampleBench all` (or a comma-separated list) runs the chart benchmarks on `chart-bench`. */
  bench: support.launchArgument("exampleBench"),
  /** A label written with each benchmark result, such as `before` or `after`. */
  benchTag: support.launchArgument("exampleBenchTag"),
};

export const automation = {
  activate: (label: string) => support.activateAccessibilityElement(label),
  typeCharacter: (character: string) => support.typeCharacter(character),
  expandSheet: () => support.expandSheet(),
  recordStatus: (status: string) => support.recordTourStatus(status),
  scrollBy: (points: number, seconds: number) => support.scrollBy(points, seconds),
  scrollToTop: (seconds: number) => support.scrollToTop(seconds),
};
