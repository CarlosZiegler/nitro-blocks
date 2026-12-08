import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeChartView } from "./NativeChartView.nitro";

type Writable<T> = { -readonly [K in keyof T]: T[K] };

/** Props of the native chart host. Arrays are in the unit square; see `NativeChartView`. */
export type NativeChartProps = Omit<SharedViewProps, "children"> & {
  mark: string;
  orientation: string;
  interaction: string;
  label: string;
  summary: string;
  revision: number;
  areaFill: number;
  areaOpacity: number;
  baseline: number;
  strokeWidth: number;
  shiftDuration: number;
  barRadius: number;
  ringThickness: number;
  ringGap: number;
  ringSweep: number;
  selectedIndex: number;
  selectionRevision: number;
  dimOpacity: number;
  revealDuration: number;
  changeDuration: number;
  stagger: number;
  valueMin: number;
  valueMax: number;
  shift: number;
  paths: readonly number[];
  pathOffsets: readonly number[];
  seriesDashes: readonly number[];
  pointX: readonly number[];
  pointY: readonly number[];
  markers: readonly number[];
  bars: readonly number[];
  slots: readonly number[];
  segments: readonly number[];
  gridY: readonly number[];
  gridX: readonly number[];
  references: readonly number[];
  bands: readonly number[];
  values: readonly number[];
  pointLabels: readonly string[];
  seriesNames: readonly string[];
  categoryLabels: readonly string[];
  endDot: boolean;
  pulse: boolean;
  animateEntry: boolean;
  reducedMotion: boolean;
  seriesColors: readonly ColorValue[];
  trackColor?: ColorValue;
  gridColor?: ColorValue;
  referenceColor?: ColorValue;
  bandColor?: ColorValue;
  crosshairColor?: ColorValue;
  haloColor?: ColorValue;
  onSelect?: (index: number, x: number, phase: string) => void;
  // Samples mode and polish; see `NativeChartView`. Optional, with the defaults of a small chart.
  source?: "geometry" | "samples";
  /** `ChartSamplesStore.handle` of the store holding the samples. */
  samplesHandle?: number;
  seriesCount?: number;
  capacity?: number;
  curve?: string;
  reduction?: string;
  visibleSamples?: number;
  domainMin?: number;
  domainMax?: number;
  gridTicks?: number;
  sampleInterval?: number;
  accessibilityBins?: number;
  selectInterval?: number;
  onDomain?: (min: number, max: number) => void;
  liveWindow?: number;
  liveSmoothing?: number;
  livePaused?: boolean;
  liveExaggerate?: boolean;
  liveMomentum?: "off" | "detect" | "up" | "down" | "flat";
  momentumArrows?: boolean;
  momentumColor?: readonly ("badge" | "line")[];
  positiveColor?: ColorValue;
  negativeColor?: ColorValue;
  badge?: "none" | "accent" | "minimal";
  badgeText?: string;
  badgeTail?: boolean;
  badgeColor?: ColorValue;
  valueGuide?: boolean;
  referenceValue?: number;
  referenceLabel?: string;
  placeholder?: "none" | "loading" | "empty";
  emptyText?: string;
  textColor?: ColorValue;
  scrubLabel?: string;
  onScrub?: (time: number, value: number, phase: string) => void;
  seriesHidden?: readonly number[];
  scrubFade?: number;
  edgeFade?: number;
  barCorner?: "round" | "squircle";
  gridDash?: number;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitChartView: { view: NativeChartView; props: NativeChartProps };
  }
}

const color = (value: ColorValue | undefined) => (value === undefined ? undefined : processColor(value));

/** The one native host every chart family draws with. */
export const ChartHost = registerView("KitChartView", () => new NativeChartView(), {
  ...viewPropsSetters,
  mark: (view, value) => {
    view.mark = value;
  },
  orientation: (view, value) => {
    view.orientation = value;
  },
  interaction: (view, value) => {
    view.interaction = value;
  },
  label: (view, value) => {
    view.label = value;
  },
  summary: (view, value) => {
    view.summary = value;
  },
  revision: (view, value) => {
    view.revision = value;
  },
  areaFill: (view, value) => {
    view.areaFill = value;
  },
  areaOpacity: (view, value) => {
    view.areaOpacity = value;
  },
  baseline: (view, value) => {
    view.baseline = value;
  },
  strokeWidth: (view, value) => {
    view.strokeWidth = value;
  },
  shiftDuration: (view, value) => {
    view.shiftDuration = value;
  },
  barRadius: (view, value) => {
    view.barRadius = value;
  },
  ringThickness: (view, value) => {
    view.ringThickness = value;
  },
  ringGap: (view, value) => {
    view.ringGap = value;
  },
  ringSweep: (view, value) => {
    view.ringSweep = value;
  },
  selectedIndex: (view, value) => {
    view.selectedIndex = value;
  },
  selectionRevision: (view, value) => {
    view.selectionRevision = value;
  },
  dimOpacity: (view, value) => {
    view.dimOpacity = value;
  },
  revealDuration: (view, value) => {
    view.revealDuration = value;
  },
  changeDuration: (view, value) => {
    view.changeDuration = value;
  },
  stagger: (view, value) => {
    view.stagger = value;
  },
  valueMin: (view, value) => {
    view.valueMin = value;
  },
  valueMax: (view, value) => {
    view.valueMax = value;
  },
  shift: (view, value) => {
    view.shift = value;
  },
  endDot: (view, value) => {
    view.endDot = value;
  },
  pulse: (view, value) => {
    view.pulse = value;
  },
  animateEntry: (view, value) => {
    view.animateEntry = value;
  },
  reducedMotion: (view, value) => {
    view.reducedMotion = value;
  },
  paths: (view, value) => {
    view.paths = value as Writable<typeof value>;
  },
  pathOffsets: (view, value) => {
    view.pathOffsets = value as Writable<typeof value>;
  },
  seriesDashes: (view, value) => {
    view.seriesDashes = value as Writable<typeof value>;
  },
  pointX: (view, value) => {
    view.pointX = value as Writable<typeof value>;
  },
  pointY: (view, value) => {
    view.pointY = value as Writable<typeof value>;
  },
  markers: (view, value) => {
    view.markers = value as Writable<typeof value>;
  },
  bars: (view, value) => {
    view.bars = value as Writable<typeof value>;
  },
  slots: (view, value) => {
    view.slots = value as Writable<typeof value>;
  },
  segments: (view, value) => {
    view.segments = value as Writable<typeof value>;
  },
  gridY: (view, value) => {
    view.gridY = value as Writable<typeof value>;
  },
  gridX: (view, value) => {
    view.gridX = value as Writable<typeof value>;
  },
  references: (view, value) => {
    view.references = value as Writable<typeof value>;
  },
  bands: (view, value) => {
    view.bands = value as Writable<typeof value>;
  },
  values: (view, value) => {
    view.values = value as Writable<typeof value>;
  },
  pointLabels: (view, value) => {
    view.pointLabels = value as Writable<typeof value>;
  },
  seriesNames: (view, value) => {
    view.seriesNames = value as Writable<typeof value>;
  },
  categoryLabels: (view, value) => {
    view.categoryLabels = value as Writable<typeof value>;
  },
  seriesColors: (view, value) => {
    view.seriesColors = value.map((entry) => processColor(entry));
  },
  trackColor: (view, value) => {
    view.trackColor = color(value);
  },
  gridColor: (view, value) => {
    view.gridColor = color(value);
  },
  referenceColor: (view, value) => {
    view.referenceColor = color(value);
  },
  bandColor: (view, value) => {
    view.bandColor = color(value);
  },
  crosshairColor: (view, value) => {
    view.crosshairColor = color(value);
  },
  haloColor: (view, value) => {
    view.haloColor = color(value);
  },
  onSelect: (view, value) => {
    view.onSelect = value;
  },
  source: (view, value) => {
    view.source = value ?? "geometry";
  },
  samplesHandle: (view, value) => {
    view.samplesHandle = value ?? 0;
  },
  seriesCount: (view, value) => {
    view.seriesCount = value ?? 1;
  },
  capacity: (view, value) => {
    view.capacity = value ?? 0;
  },
  curve: (view, value) => {
    view.curve = value ?? "monotone";
  },
  reduction: (view, value) => {
    view.reduction = value ?? "auto";
  },
  visibleSamples: (view, value) => {
    view.visibleSamples = value ?? 0;
  },
  domainMin: (view, value) => {
    view.domainMin = value ?? Number.NaN;
  },
  domainMax: (view, value) => {
    view.domainMax = value ?? Number.NaN;
  },
  gridTicks: (view, value) => {
    view.gridTicks = value ?? 0;
  },
  sampleInterval: (view, value) => {
    view.sampleInterval = value ?? 0;
  },
  accessibilityBins: (view, value) => {
    view.accessibilityBins = value ?? 0;
  },
  selectInterval: (view, value) => {
    view.selectInterval = value ?? 0;
  },
  onDomain: (view, value) => {
    view.onDomain = value;
  },
  liveWindow: (view, value) => {
    view.liveWindow = value ?? 0;
  },
  liveSmoothing: (view, value) => {
    view.liveSmoothing = value ?? 0.08;
  },
  livePaused: (view, value) => {
    view.livePaused = value ?? false;
  },
  liveExaggerate: (view, value) => {
    view.liveExaggerate = value ?? false;
  },
  liveMomentum: (view, value) => {
    view.liveMomentum = value ?? "off";
  },
  momentumArrows: (view, value) => {
    view.momentumArrows = value ?? false;
  },
  momentumColor: (view, value) => {
    view.momentumColor = [...(value ?? [])];
  },
  positiveColor: (view, value) => {
    view.positiveColor = color(value);
  },
  negativeColor: (view, value) => {
    view.negativeColor = color(value);
  },
  badge: (view, value) => {
    view.badge = value ?? "none";
  },
  badgeText: (view, value) => {
    view.badgeText = value ?? "";
  },
  badgeColor: (view, value) => {
    view.badgeColor = color(value);
  },
  badgeTail: (view, value) => {
    view.badgeTail = value ?? true;
  },
  valueGuide: (view, value) => {
    view.valueGuide = value ?? false;
  },
  referenceValue: (view, value) => {
    view.referenceValue = value ?? Number.NaN;
  },
  referenceLabel: (view, value) => {
    view.referenceLabel = value ?? "";
  },
  placeholder: (view, value) => {
    view.placeholder = value ?? "none";
  },
  emptyText: (view, value) => {
    view.emptyText = value ?? "";
  },
  textColor: (view, value) => {
    view.textColor = color(value);
  },
  scrubLabel: (view, value) => {
    view.scrubLabel = value ?? "";
  },
  onScrub: (view, value) => {
    view.onScrub = value;
  },
  seriesHidden: (view, value) => {
    view.seriesHidden = (value ?? []) as Writable<readonly number[]>;
  },
  scrubFade: (view, value) => {
    view.scrubFade = value ?? 1;
  },
  edgeFade: (view, value) => {
    view.edgeFade = value ?? 0;
  },
  barCorner: (view, value) => {
    view.barCorner = value ?? "round";
  },
  gridDash: (view, value) => {
    view.gridDash = value ?? 0;
  },
});
