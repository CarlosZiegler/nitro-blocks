import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/ExampleSupport'

export type NativeTouchPhase = "down" | "move" | "up" | "cancel"

export interface GaugeArcSample {
  target: number
  displayed: number
  animationStart?: number
  strokeColor: number[]
}

export interface EffectSample {
  /** The display link is delivering frames. */
  running: boolean
  /** The effect's clock runs (not reduced, paused or inactive). */
  animated: boolean
  /** Frames the GPU has finished since the view was created. */
  frames: number
  /** Mean GPU time per frame, in milliseconds. */
  gpuMilliseconds: number
  level: number
  stage: number
  head: number
}

/** Automation hooks for the example app: launch arguments and scripted scrolling for recordings. */
@iOS({ language: 'swift', implementation: { className: 'HybridExampleSupport' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridExampleSupport' } })
export declare class ExampleSupport extends HybridObject {
  public constructor()
  /** Installs or updates a native descendant in the AutoSkeleton harness. */
  configureAutoSkeletonFixture(label: string, fixture: string): boolean
  /** Samples the rendered native host: any bone, interior, corner, overflow, mask hole, pulse, shimmer. */
  sampleAutoSkeleton(label: string): boolean[]
  /** Crash-lab only: ends the process with a native crash (`"jvm"` or `"signal"` on Android, `"swift"` on iOS). */
  crashNatively(kind: string): void
  /** Requests an OS biometric match for the fictional wallet. */
  requestWalletBiometrics(reason: string, cancelLabel: string, onResult: (matched: boolean) => void): void
  cancelWalletBiometrics(): void
  /** Activates a mounted native accessibility element in the example harness. */
  activateAccessibilityElement(label: string): boolean
  /** The value of a launch argument such as `-exampleRoute button`, if present. */
  launchArgument(name: string): string | undefined
  /** Recording-only hooks. The focused editor receives genuine keyboard input. */
  typeCharacter(character: string): boolean
  expandSheet(): boolean
  recordTourStatus(status: string): void
  /** Scrolls the front-most vertical scroll view by `points` over `seconds`, eased, on the display link. */
  scrollBy(points: number, seconds: number): void
  /** Scrolls the front-most vertical scroll view back to its top over `seconds`. */
  scrollToTop(seconds: number): void
  /** Sets the native scroll offset to a fraction of its range. */
  scrollToFraction(fraction: number, horizontal: boolean): void
  /** Scrolls an Android fixture and reports whether its own scroll listener was called. */
  scrollWithListener(label: string, fraction: number): boolean
  /** Reads the leading and trailing alpha values of the native scroll mask, if installed. */
  scrollMaskEdgeAlphas(horizontal: boolean): number[]
  /** Resolves a UIKit hit and sends the hit control a touch-up-inside action. */
  pressAt(x: number, y: number): boolean
  /** Counts glass effect siblings in the front-most glass container. */
  directGlassCapsules(): number
  /** Posts the UIKit notification so the harness can exercise a live preference change. */
  postReduceTransparencyChange(): void
  /** Reads the width of the first native sibling of a labeled control. */
  firstSiblingWidth(label: string): number | undefined
  /** Exercises a mounted UIKit stepper through its accessibility or value-changed event path. */
  adjustStepper(label: string, increment: boolean, accessibility: boolean): boolean
  /** Samples the iOS gauge arc and optionally pauses it after it has started moving. */
  sampleGaugeArc(label: string, pauseAnimation: boolean): GaugeArcSample | undefined
  /** Reads whether an iOS shimmer animation carries a test marker, optionally adding it first. */
  sampleShimmerMarker(label: string, mark: boolean): boolean | undefined
  /** Reads the diagnostics of the first mounted native effect of this kind (iOS debug builds). */
  sampleEffect(effect: string): EffectSample | undefined
  /** Posts a UIKit lifecycle notification to exercise the effect clock (iOS debug builds). */
  postEffectApplicationVisibility(backgrounded: boolean): void
  /** Sends a touch down/up pair to a labeled Android view at a horizontal fraction of its width. */
  tapNativeView(label: string, horizontalFraction: number): boolean
  /**
   * Sends one touch phase at fractional coordinates in the labeled view: an Android MotionEvent,
   * or UIControl touch tracking on iOS (label of the control or of one of its accessibility elements).
   */
  dispatchNativeTouch(label: string, phase: NativeTouchPhase, x: number, y: number): boolean
  /** The labeled native range slider's thumb positions as normalized [low, high], read from the platform view. */
  nativeRangeSliderValues(label: string): number[]
  /** Whether an attached Android window other than the Activity contains this label. */
  hasNativeWindow(label: string): boolean
  /** Performs VoiceOver's increment or decrement on the accessibility element with this label. */
  adjustAccessibilityElement(label: string, increment: boolean): boolean
  /** Reads a focused iOS element's custom actions, optionally adding a fixture action. */
  accessibilityActionNames(label: string, fixtureAction?: string): string[]
  /** Reads the accessibility value of the element with this label. */
  accessibilityValueOf(label: string): string | undefined
  /**
   * Releases a drag on the labeled horizontal scroll view: begins a drag, moves the offset by
   * `distance` points and ends it with `velocity` (points per millisecond), as a finger would.
   */
  releaseHorizontalDrag(label: string, distance: number, velocity: number): boolean
  /** Performs VoiceOver's escape on the front-most presented view controller. */
  performAccessibilityEscape(): boolean
  /** The class name of the front-most presented view controller, or undefined when none is presented. */
  presentedControllerName(): string | undefined
  /**
   * Operates the presented native date picker's own control for one field (`"year"`, `"month"`
   * or `"day"`), as a finger would. iOS turns that component of the UIDatePicker's wheel
   * (UIPickerView) to `value` and lets UIDatePicker compose the date. Android operates the
   * calendar-mode DatePicker's UI: a year list item, the previous/next month arrows (paging
   * selects no day), or a touch on a day cell of the shown month. The helper never composes or
   * clamps a date itself.
   * Returns false when no picker is presented or the field's control cannot be found.
   */
  spinDatePicker(field: string, value: number): boolean
  /**
   * The date the presented native picker shows in its own views: the selected title of each iOS
   * wheel component, or the Android calendar header (year and date). Undefined when none is presented.
   */
  presentedDatePickerText(): string | undefined
  /** The YYYY-MM-DD day shown by the presented native date picker, or undefined when none is presented. */
  presentedDatePickerValue(): string | undefined
}
