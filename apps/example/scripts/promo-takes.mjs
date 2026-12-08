const wait = (seconds) => ({ operation: "wait", seconds });
const tap = (label) => ({ operation: "tap", label });
const touch = (x, y) => ({ operation: "tap", point: [x, y] });
const drag = (from, to, speed = 180) => ({
  operation: "drag",
  point: from,
  end: to,
  seconds: speed,
});
const scroll = (from, to, speed = 240) => ({
  operation: "scroll",
  point: [0.97, from],
  end: [0.97, to],
  seconds: speed,
});

function demo(name, title, group, description, actions, options = {}) {
  return {
    name,
    route: `nitroui://component/${name}?present=1`,
    title,
    group,
    description,
    scheme: "dark",
    prepare: [wait(0.7)],
    actions,
    ...options,
  };
}

const metal = demo(
  "liquid-metal",
  "LiquidMetal",
  "Effects",
  "Chrome reflections travel across an upgrade button and two sculpted metal shapes.",
  [wait(8)],
);

export const takes = [
  demo(
    "border-beam",
    "BorderBeam",
    "Effects",
    "A spectrum beam traces an assistant card, fades out on Stop and returns on Start.",
    [wait(2.2), tap("Stop"), wait(1.05), tap("Start"), wait(3.1)],
  ),
  demo(
    "thinking-orb",
    "ThinkingOrb",
    "Effects",
    "A spectrum orb shifts from thinking into simulated speech and then settles to idle.",
    [wait(1.8), tap("Simulated"), wait(3.2), tap("Idle"), wait(1.7)],
  ),
  demo(
    "voice-glow",
    "VoiceGlow",
    "Effects",
    "The glow follows simulated speech, fades during silence and pulses while processing.",
    [wait(2.6), tap("Silence"), wait(1.2), tap("Process"), wait(2.7), tap("Simulated"), wait(1.4)],
  ),
  demo(
    "voice-ring",
    "VoiceRing",
    "Effects",
    "Loops bend around simulated speech, sweep while processing and settle to idle.",
    [wait(0.65), tap("Simulated"), wait(2.8), tap("Processing"), wait(2.5), tap("Idle"), wait(1.4)],
  ),
  metal,
  {
    ...metal,
    name: "liquid-metal-light",
    scheme: "light",
    description: "The light appearance shows silver reflections and color dispersion on the same surfaces.",
  },
  demo(
    "generation-loader",
    "GenerationLoader",
    "Effects",
    "A mosaic animates as the image generates, then dissolves into an illustrated lake at dawn.",
    [wait(3.1), tap("Generate"), wait(4.5)],
  ),
  demo(
    "gooey",
    "Gooey",
    "Effects",
    "The current onboarding step stretches into the next dot and springs back on Previous.",
    [wait(0.85), tap("Next"), wait(1.35), tap("Next"), wait(1.25), tap("Previous"), wait(2.3)],
  ),
  demo(
    "glass-surface",
    "Toolbar · Liquid Glass",
    "Effects",
    "Inbox actions sit over a gradient while the toolbar switches from regular glass to clear, solid and back.",
    [wait(1.0), tap("Clear"), wait(1.5), tap("Solid"), wait(1.4), tap("Regular"), wait(2)],
  ),
  demo(
    "skeleton",
    "Skeleton Shimmer",
    "Effects",
    "A highlight sweeps across a loading profile card, which reveals its image and text on demand.",
    [wait(2.25), tap("Show content"), wait(2), tap("Show placeholder"), wait(2.7)],
  ),
  demo(
    "line-chart",
    "LineChart",
    "Charts",
    "Scrub two finance series, then toggle Revenue to watch the axis refit around Costs.",
    [
      wait(0.7), drag([0.23, 0.48], [0.86, 0.48], 130), wait(0.8),
      tap("Revenue"), wait(1.7), tap("Revenue"), wait(1.7),
    ],
  ),
  demo(
    "bar-chart",
    "BarChart",
    "Charts",
    "Scrub a week of activity and watch the bars morph to a new daily step count.",
    [
      wait(0.6), drag([0.21, 0.48], [0.86, 0.48], 150), wait(0.65),
      tap("New data"), wait(1.75), tap("New data"), wait(1.7),
    ],
  ),
  demo(
    "ring-chart",
    "RingChart",
    "Charts",
    "Select two budget segments, then redraw their proportions with new data.",
    [
      wait(0.8), touch(0.73, 0.39), wait(1.25), touch(0.27, 0.39),
      wait(1.25), tap("New data"), wait(2.4),
    ],
  ),
  demo(
    "sparkline",
    "Sparkline",
    "Charts",
    "Two compact revenue and churn cards morph their area and bar series as new readings arrive.",
    [wait(0.8), tap("New data"), wait(2.4), tap("New data"), wait(2.4)],
  ),
  demo(
    "live-line",
    "LiveLine",
    "Charts",
    "A simulated price feed updates continuously while the viewer scrubs and switches the time window.",
    [wait(2.1), drag([0.24, 0.52], [0.76, 0.52], 150), wait(0.65), tap("10 s"), wait(3.2)],
  ),
  demo(
    "gauge",
    "Gauge",
    "Charts",
    "A native storage gauge animates its progress arc through 25%, 80% and 50%.",
    [wait(0.8), tap("25"), wait(1.5), tap("80"), wait(1.65), tap("50"), wait(1.75)],
  ),
  demo(
    "finance",
    "Fernway · Finance Showcase",
    "Showcase",
    "Open Fernway from the component catalog, scroll through the dashboard, scrub spending, change periods and open a transaction detail sheet.",
    [
      wait(0.6),
      tap("Fernway"),
      wait(2),
      scroll(0.8, 0.38, 185),
      wait(2),
      scroll(0.34, 0.8, 235),
      wait(0.8),
      tap("Analytics"),
      wait(1.6),
      drag([0.19, 0.38], [0.84, 0.38]),
      wait(1.4),
      tap("This month"),
      wait(1.7),
      drag([0.81, 0.38], [0.28, 0.38]),
      wait(1.3),
      scroll(0.78, 0.36, 185),
      wait(2),
      tap("Home"),
      wait(1.4),
      tap("Fable Coffee"),
      wait(2.6),
      drag([0.5, 0.51], [0.5, 0.26], 180),
      wait(1.6),
      tap("Done"),
      wait(1.2),
    ],
    { route: "catalog", arguments: [] },
  ),
];
