const presentationDemos = new Set([
  "border-beam",
  "thinking-orb",
  "voice-glow",
  "voice-ring",
  "liquid-metal",
  "generation-loader",
  "gooey",
  "glass-surface",
  "skeleton",
  "line-chart",
  "bar-chart",
  "ring-chart",
  "sparkline",
  "live-line",
  "gauge",
]);

/** The example's existing route launch argument accepts a slug or a component URL. */
export function resolveExampleRoute(input: string | undefined) {
  const link = /^nitroui:\/\/component\/([a-z0-9-]+)(?:\?([^#]*))?$/.exec(input ?? "");
  if (!link) return { route: input, present: false };

  const [, route, query] = link;
  const flags = query?.split("&").filter((parameter) => parameter.split("=")[0] === "present");
  return {
    route,
    present: presentationDemos.has(route) && flags?.length === 1 && flags[0] === "present=1",
  };
}
