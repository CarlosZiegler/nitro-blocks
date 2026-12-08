package com.margelo.nitro.uikit

import androidx.annotation.Keep

/**
 * The shared C++ chart core (`cpp/include/KitChartCore.h`) through JNI. A chart view holds a
 * reference to the session of the JavaScript `ChartSamplesStore` (`samplesHandle`), which fills
 * it; path data is copied into float arrays the view reuses, so a frame allocates nothing.
 */
@Keep
internal object ChartCore {
  /** The session of a JavaScript `ChartSamplesStore` by its `handle` id, with a reference; 0 when gone. */
  external fun acquire(id: Long): Long

  external fun release(handle: Long)

  external fun configure(
    handle: Long,
    seriesCount: Int,
    capacity: Long,
    curve: Int,
    reduction: Int,
    live: Boolean,
    includeZero: Boolean,
    nice: Boolean,
    tickCount: Double,
    fixedMin: Double,
    fixedMax: Double,
  )

  external fun revision(handle: Long): Long

  external fun firstIndex(handle: Long): Long

  external fun lastIndex(handle: Long): Long

  external fun value(handle: Long, series: Int, index: Long): Double

  /** Writes the domain's min and max into `out`. */
  external fun domain(handle: Long, out: DoubleArray)

  /** Writes up to `out.size` ticks and returns how many there are. */
  external fun ticks(handle: Long, out: DoubleArray): Int

  /** Builds a series' path data and copies it when `out` is large enough; returns its length. */
  external fun build(
    handle: Long,
    series: Int,
    start: Double,
    span: Double,
    min: Double,
    max: Double,
    pixels: Double,
    out: FloatArray,
  ): Int

  /** Copies the latest build of a series into `out` without building again. */
  external fun copyPath(handle: Long, series: Int, out: FloatArray): Int

  external fun nearest(handle: Long, start: Double, span: Double, unitX: Double): Long

  external fun bins(handle: Long, series: Int, from: Long, to: Long, count: Int, summaries: DoubleArray, indexes: LongArray): Int

  /** The chart clock: seconds since the Unix epoch, as JavaScript's `Date.now() / 1000`. */
  external fun now(): Double

  /** The time of a kept sample, NaN when it is not kept. */
  external fun time(handle: Long, series: Int, index: Long): Double

  /** Ticks of any min…max into `out`; returns how many there are. */
  external fun ticksOf(min: Double, max: Double, count: Double, out: DoubleArray): Int

  /** How a live line moves; `momentum` 0 off, 1 detect, 2 up, 3 down, 4 flat. */
  external fun liveConfigure(
    handle: Long,
    window: Double,
    smoothing: Double,
    exaggerate: Boolean,
    snap: Boolean,
    paused: Boolean,
    momentum: Int,
    pulse: Boolean,
    loading: Boolean,
    hiddenSeries: Int,
  )

  /** Steps the live line to `now` and writes the frame into `out` in `FRAME_*` order. */
  external fun liveStep(handle: Long, now: Double, out: DoubleArray)

  /**
   * Builds one series of a live line ending at its head; copies the path data into `out` when it
   * fits and the head's unit x and y into `head`. Returns the length.
   */
  external fun buildLive(handle: Long, series: Int, headX: Double, pixels: Double, out: FloatArray, head: FloatArray): Int

  external fun liveHead(handle: Long, series: Int): Double

  /** The chart-clock time at unit x with the head at `headX`. */
  external fun liveTimeAt(handle: Long, unitX: Double, headX: Double): Double

  /** Unit y where the series' latest built path crosses unit x, NaN outside it. */
  external fun pathY(handle: Long, series: Int, unitX: Double): Double

  /** The loading placeholder's path data at `time`, copied into `out` when it fits; returns its length. */
  external fun placeholder(handle: Long, time: Double, out: FloatArray): Int

  const val FRAME_NOW = 0
  const val FRAME_WINDOW = 1
  const val FRAME_MIN = 2
  const val FRAME_MAX = 3
  const val FRAME_TARGET_MIN = 4
  const val FRAME_TARGET_MAX = 5
  const val FRAME_MOMENTUM = 6
  const val FRAME_SETTLING = 7
  const val FRAME_HAS_HEAD = 8
  const val FRAME_TINT = 9
  const val FRAME_ARROW_UP = 10
  const val FRAME_ARROW_DOWN = 11
  const val FRAME_CHEVRON0 = 12
  const val FRAME_CHEVRON1 = 13
  const val FRAME_PULSE = 14
  const val FRAME_BADGE = 15
  const val FRAME_DATA_OPACITY = 16
  const val FRAME_SIZE = 17

  fun momentumCode(momentum: String): Int = when (momentum) {
    "detect" -> 1
    "up" -> 2
    "down" -> 3
    "flat" -> 4
    else -> 0
  }

  const val MOVE = 0f
  const val CUBIC = 1f
  const val LINE = 2f

  fun curveCode(curve: String): Int = when (curve) {
    "linear" -> 1
    "step" -> 2
    else -> 0
  }

  fun reductionCode(reduction: String): Int = when (reduction) {
    "lttb" -> 1
    "minmax" -> 2
    "none" -> 3
    else -> 0
  }
}
