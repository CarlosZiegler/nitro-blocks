import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeChartView";

/**
 * One native drawing surface for every chart family. Small charts send their geometry: JavaScript
 * computes it in a unit square (`nitro-blocks/charts`) and the host scales it to its bounds. Large
 * and streaming line charts send samples instead (`source: "samples"`): the host keeps them in the
 * shared C++ core, reduces them to the screen, owns the animation clock and the gesture, and
 * reports semantic events back. Both draw with Core Animation layers on iOS and a Canvas on
 * Android, animate entry and changes, follow the finger while scrubbing and expose the data to
 * VoiceOver and TalkBack.
 *
 * Geometry is applied when `revision` changes, so selection and color updates never restart a
 * running animation.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeChartView" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeChartView" } })
export declare class NativeChartView extends View {
  public constructor();
  /** `line`, `bar` or `ring`. */
  mark: string;
  /** Increments whenever the geometry arrays change. */
  revision: number;

  // Line marks.
  /** Path data of every series (see `curvePath`), one after another. */
  paths: number[];
  /** Start of each series in `paths`, then its length. */
  pathOffsets: number[];
  /** 0 no fill, 1 a gradient that fades toward the baseline, 2 a flat translucent fill. */
  areaFill: number;
  /** Opacity of the fill at the line. */
  areaOpacity: number;
  /** Unit y the fill closes to. */
  baseline: number;
  /** Line width in points. */
  strokeWidth: number;
  /** Per series: 1 draws a dashed line. */
  seriesDashes: number[];
  /** x of each point index, shared by every series. */
  pointX: number[];
  /** `[series * count + index]` y of each point, NaN for a gap. */
  pointY: number[];
  /** Pairs of `[series, index]` drawn as dots. */
  markers: number[];
  /** A dot on the last point of the first series; pulses when `pulse` and motion is allowed. */
  endDot: boolean;
  pulse: boolean;
  /** Slots the line moved left since the previous revision; the host slides instead of morphing. */
  shift: number;
  /** Seconds the slide takes, usually the interval between live values. */
  shiftDuration: number;

  // Samples: the host owns the data.
  /** `geometry` draws the arrays above; `samples` draws what `replaceSamples` and `appendSamples` sent. */
  source: string;
  /** Series in `samples` mode. */
  seriesCount: number;
  /** Samples kept per series; 0 keeps every replaced sample. */
  capacity: number;
  /** `monotone`, `linear` or `step`. */
  curve: string;
  /** `auto`, `lttb`, `minmax` or `none`: how a series denser than the screen is reduced. */
  reduction: string;
  /** Samples across the plot; 0 shows every kept sample. */
  visibleSamples: number;
  /** Fixed value domain; NaN follows the data (the live policy when `sampleInterval` is above 0). */
  domainMin: number;
  domainMax: number;
  /** Grid lines the host places on the domain's ticks, about this many intervals; 0 draws none. */
  gridTicks: number;
  /** Seconds between live samples: the line slides one sample in this time. 0 for a still series. */
  sampleInterval: number;
  /** Ranges of samples VoiceOver and TalkBack step through; `pointLabels` reads one per range. */
  accessibilityBins: number;
  /** Seconds between scrub `move` events sent to JavaScript; the crosshair itself follows every frame. */
  selectInterval: number;
  /** Called when the live value domain changes, so JavaScript can relabel the axis. */
  onDomain: ((min: number, max: number) => void) | undefined;
  /**
   * The `handle` of the `ChartSamplesStore` that holds the samples. The store and the view share
   * one core session; JavaScript fills it through the store, where `ArrayBuffer` samples are read
   * in place, and tells the view with `samplesChanged`.
   */
  samplesHandle: number;
  /** The store replaced (`appended` -1) or appended to a series: draw, slide or morph. */
  samplesChanged(series: number, appended: number): void;
  /** The sample at an absolute index, NaN when it is not kept. */
  sampleAt(series: number, index: number): number;
  /**
   * `bins` equal ranges of the kept samples of a series, oldest first: min, max, mean and the
   * index of the largest sample for each, flattened. JavaScript turns them into the spoken labels
   * of a live chart (`pointLabels`).
   */
  sampleSummary(series: number, bins: number): number[];

  // A live line (`sampleInterval` above 0) scrolls by the chart clock; see `LiveLine`.
  /** Seconds of history left of the head; switching it morphs over 750 ms. */
  liveWindow: number;
  /** Share of the gap the head covers per 60 Hz frame (adaptive above it), 0…1. */
  liveSmoothing: number;
  /** Stops the scroll; samples keep arriving and the line catches up on resume. */
  livePaused: boolean;
  /** A tight value range that makes small moves visible. */
  liveExaggerate: boolean;
  /** `off`, `detect`, `up`, `down` or `flat`: the arrows and the momentum color. */
  liveMomentum: string;
  /** Two chevrons right of the dot that run in the momentum's direction. */
  momentumArrows: boolean;
  /** Parts that take the momentum color: `badge` and `line`. */
  momentumColor: string[];
  positiveColor: number | undefined;
  negativeColor: number | undefined;
  /** `none`, `accent` or `minimal`: a value pill right of the head. */
  badge: string;
  /** The badge's text, formatted in JavaScript at the readout rate. */
  badgeText: string;
  /** The badge fill (accent) or outline (minimal). */
  badgeColor: number | undefined;
  /** A pointed tail from the badge toward the dot. */
  badgeTail: boolean;
  /** A dashed line across the plot at the head's value. */
  valueGuide: boolean;
  /** A labeled horizontal reference line at this value; NaN for none. */
  referenceValue: number;
  referenceLabel: string;
  /** `none`, `loading` (a breathing placeholder line) or `empty` (a faint line around `emptyText`). */
  placeholder: string;
  emptyText: string;
  /** Labels and the badge's minimal text. */
  textColor: number | undefined;
  /** The scrub label, formatted in JavaScript from `onScrub`; the host places it. */
  scrubLabel: string;
  /** While a finger scrubs a live line: the time and value under it (series 0), and the phase. */
  onScrub: ((time: number, value: number, phase: string) => void) | undefined;

  // Polish.
  /** Per series: 1 hides it. The host fades it out and back in. */
  seriesHidden: number[];
  /** While scrubbing a line, the part right of the crosshair fades to this opacity; 1 keeps it. */
  scrubFade: number;
  /** A gradient that fades the line's oldest edge out, in points; 0 for none. */
  edgeFade: number;
  /** `round` or `squircle` bar corners. */
  barCorner: string;
  /** Dash length of the grid lines in points; 0 draws them solid. */
  gridDash: number;

  // Bar marks.
  /** `BAR_FIELDS` numbers per bar (see `barGeometry`). */
  bars: number[];
  /** `vertical` or `horizontal`. */
  orientation: string;
  /** Bar corner radius in points. */
  barRadius: number;
  /** Center of each category along the cross axis. */
  slots: number[];

  // Ring marks.
  /** `[start, end]` pairs as fractions of the sweep. */
  segments: number[];
  /** Ring width in points. */
  ringThickness: number;
  /** Points of empty space between segments. */
  ringGap: number;
  /** Share of a full turn the ring covers, from the top clockwise: 1 for a full ring, 0.5 for a half. */
  ringSweep: number;

  // Guides.
  /** Unit y of horizontal grid lines. */
  gridY: number[];
  /** Unit x of vertical grid lines. */
  gridX: number[];
  /** Unit positions along the value axis of dashed reference lines. */
  references: number[];
  /** `[from, to]` pairs along the value axis of shaded bands. */
  bands: number[];

  // Colors, as processed RGBA numbers.
  seriesColors: number[];
  trackColor: number | undefined;
  gridColor: number | undefined;
  referenceColor: number | undefined;
  bandColor: number | undefined;
  crosshairColor: number | undefined;
  /** The ring around selection dots; the surface the chart sits on. */
  haloColor: number | undefined;

  // Selection.
  /** The selected index, -1 for none. Ignored while a finger is down. */
  selectedIndex: number;
  /**
   * Increments after every selection a person made on the host, whether or not the owner accepted
   * it. The update makes the host show `selectedIndex` again, so a refused or unchanged controlled
   * value replaces the selection the host drew under the finger.
   */
  selectionRevision: number;
  /** `none`, `scrub` (follow a finger, clear on lift) or `tap` (select and keep). */
  interaction: string;
  /** Opacity of the marks that are not selected while something is. */
  dimOpacity: number;
  /**
   * Called with the snapped index (-1 when the selection clears), the point's x in the view in
   * points and the phase: `begin`, `move`, `end`, `tap` or `accessibility`.
   */
  onSelect: ((index: number, x: number, phase: string) => void) | undefined;

  // Motion. Durations are seconds.
  /** Draw the first geometry in: trace, grow or sweep. */
  animateEntry: boolean;
  revealDuration: number;
  changeDuration: number;
  /** Delay between bars or segments as they enter. */
  stagger: number;
  /** The theme reduces motion: every change lands at once and nothing loops. */
  reducedMotion: boolean;

  // Accessibility. Strings come localized from the app.
  label: string;
  /** What VoiceOver and TalkBack read before any point is selected. */
  summary: string;
  /** One spoken label per point or category. */
  pointLabels: string[];
  seriesNames: string[];
  /** Category names for the Audio Graph x axis. */
  categoryLabels: string[];
  /** `[series * count + index]` raw values for the Audio Graph, NaN for a gap. */
  values: number[];
  valueMin: number;
  valueMax: number;
}
