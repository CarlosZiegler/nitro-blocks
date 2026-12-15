package com.margelo.nitro.uikit

import android.graphics.Path
import kotlin.math.max
import kotlin.math.min

/** How the host shows samples it keeps, from its props. */
internal data class SamplesConfig(
  val seriesCount: Int = 1,
  val capacity: Int = 0,
  val curve: String = "monotone",
  val reduction: String = "auto",
  val visibleSamples: Int = 0,
  /** Fixed domain bounds; NaN follows the data. */
  val domainMin: Double = Double.NaN,
  val domainMax: Double = Double.NaN,
  val gridTicks: Double = 4.0,
  val sampleInterval: Double = 0.0,
  val accessibilityBins: Int = 0,
) {
  val live: Boolean get() = sampleInterval > 0

  override fun equals(other: Any?): Boolean =
    other is SamplesConfig && seriesCount == other.seriesCount && capacity == other.capacity && curve == other.curve &&
      reduction == other.reduction && visibleSamples == other.visibleSamples && sameBound(domainMin, other.domainMin) &&
      sameBound(domainMax, other.domainMax) && gridTicks == other.gridTicks && sampleInterval == other.sampleInterval &&
      accessibilityBins == other.accessibilityBins

  override fun hashCode(): Int = seriesCount * 31 + capacity

  private fun sameBound(a: Double, b: Double) = (a.isNaN() && b.isNaN()) || a == b
}

/** How a live line moves, from its props (see `KCLiveConfig`). */
internal data class LiveSettings(
  /** Seconds of history left of the head. */
  val window: Double = 30.0,
  val smoothing: Double = 0.08,
  val exaggerate: Boolean = false,
  val paused: Boolean = false,
  /** `off`, `detect`, `up`, `down` or `flat`. */
  val momentum: String = "off",
  val pulse: Boolean = true,
  val loading: Boolean = false,
  val hiddenSeries: Int = 0,
)

/** What the plot shows: see `KCView` in `KitChartCore.h`. */
internal class SampleView {
  var start = 0.0
  var span = 1.0
  var min = 0.0
  var max = 1.0
  var pixels = 1.0

  fun unitX(index: Long): Double = (index - start) / span

  fun unitY(value: Double): Double = unitY(value, min, max)

  companion object {
    /** Unit y in min…max, in halves so a domain near the limits of a double stays finite. */
    fun unitY(value: Double, min: Double, max: Double): Double {
      val half = max / 2 - min / 2
      return if (half > 0 && half.isFinite()) 1 - (value / 2 - min / 2) / half else 0.5
    }
  }
}

/**
 * The samples a chart view draws: the core session of the JavaScript `ChartSamplesStore` it holds
 * a reference to. A still series is drawn by index; a live one by time, from the core's per-frame
 * step (`stepLive`), which also eases its value domain. Every buffer is reused, so a frame
 * allocates nothing.
 */
internal class ChartSamples {
  private var core = 0L
  var config = SamplesConfig()
    private set
  var settings = LiveSettings()
    private set
  private var snap = false
  /** The latest live step, in `ChartCore.FRAME_*` order. */
  val frame = DoubleArray(ChartCore.FRAME_SIZE)
  private val headOut = FloatArray(2)
  var shownMin = 0.0
    private set
  var shownMax = 1.0
    private set
  var targetMin = 0.0
    private set
  var targetMax = 1.0
    private set
  private var hasDomain = false
  private val domainOut = DoubleArray(2)
  private val tickOut = DoubleArray(64)
  private var pathOut = FloatArray(4096)
  private var binsRevision = -1L
  var binPeaks = LongArray(0)
    private set
  var binMeans = DoubleArray(0)
    private set
  /** Called when the data's domain changes. */
  var onDomain: ((Double, Double) -> Unit)? = null

  val view = SampleView()

  val hasCore: Boolean get() = core != 0L
  val revision: Long get() = if (core == 0L) -1 else ChartCore.revision(core)
  val firstIndex: Long get() = if (core == 0L) 0 else ChartCore.firstIndex(core)
  val lastIndex: Long get() = if (core == 0L) -1 else ChartCore.lastIndex(core)
  val isEmpty: Boolean get() = lastIndex < 0
  val count: Long get() = if (isEmpty) 0 else lastIndex - firstIndex + 1

  private var handle = 0.0

  private fun adopt(next: Double) {
    if (next == handle) return
    handle = next
    val session = if (next > 0 && next.isFinite()) ChartCore.acquire(next.toLong()) else 0L
    if (core != 0L) ChartCore.release(core)
    core = session
    hasDomain = false
    frame.fill(0.0)
    binsRevision = -1
  }

  /** The view went away without a new handle: drop its reference to the session. */
  protected fun finalize() {
    if (core != 0L) ChartCore.release(core)
  }

  /** Applies the settled props to the incoming store without resizing either store with stale props. */
  fun configure(next: SamplesConfig, handle: Double): Boolean {
    if (next == config && handle == this.handle) return false
    adopt(handle)
    config = next
    applyConfig()
    return true
  }

  private fun applyConfig() {
    if (core == 0L) return
    val next = config
    ChartCore.configure(
      core,
      max(next.seriesCount, 1),
      max(next.capacity, 0).toLong(),
      ChartCore.curveCode(next.curve),
      ChartCore.reductionCode(next.reduction),
      next.live,
      false,
      true,
      if (next.gridTicks > 0) next.gridTicks else 4.0,
      next.domainMin,
      next.domainMax,
    )
    refreshDomain()
    applyLive()
  }

  /** Sets how the live line moves; `reduced` when motion is reduced. */
  fun configureLive(next: LiveSettings, reduced: Boolean) {
    if (next == settings && reduced == snap) return
    settings = next
    snap = reduced
    applyLive()
  }

  private fun applyLive() {
    if (core == 0L || !config.live) return
    val next = settings
    ChartCore.liveConfigure(
      core,
      next.window,
      next.smoothing,
      next.exaggerate,
      snap,
      next.paused,
      ChartCore.momentumCode(next.momentum),
      next.pulse,
      next.loading,
      next.hiddenSeries,
    )
  }

  /** The store replaced a series (`appended` -1) or appended to it. A live line eases on its clock. */
  fun changed() {
    binsRevision = -1
    if (!config.live) refreshDomain()
  }

  private fun refreshDomain() {
    if (core == 0L || config.live) return
    ChartCore.domain(core, domainOut)
    shownMin = domainOut[0]
    shownMax = domainOut[1]
    setDomain(domainOut[0], domainOut[1])
    hasDomain = hasDomain || !isEmpty
  }

  private fun setDomain(min: Double, max: Double) {
    val changed = min != targetMin || max != targetMax
    targetMin = min
    targetMax = max
    if (changed) onDomain?.invoke(min, max)
  }

  /** Advances the live line to `now` (chart clock seconds): the head, the domain, the cues. */
  fun stepLive(now: Double) {
    if (core == 0L || !config.live) return
    ChartCore.liveStep(core, now, frame)
    shownMin = frame[ChartCore.FRAME_MIN]
    shownMax = frame[ChartCore.FRAME_MAX]
    if (hasHead) setDomain(frame[ChartCore.FRAME_TARGET_MIN], frame[ChartCore.FRAME_TARGET_MAX])
  }

  val hasHead: Boolean get() = frame[ChartCore.FRAME_HAS_HEAD] != 0.0
  val settling: Boolean get() = frame[ChartCore.FRAME_SETTLING] != 0.0

  /** Unit x of a sample of a live line with its head at unit x `headX`. */
  fun liveUnitX(index: Long, headX: Double, series: Int = 0): Double {
    if (core == 0L) return Double.NaN
    val time = ChartCore.time(core, series, index)
    val window = if (frame[ChartCore.FRAME_WINDOW] > 0) frame[ChartCore.FRAME_WINDOW] else 1.0
    return (time - (frame[ChartCore.FRAME_NOW] - window)) / window * headX
  }

  /**
   * The time, value and unit y where a live series' latest path crosses unit x, into `out`; false
   * when the path does not reach it.
   */
  fun liveScrub(unitX: Double, headX: Double, series: Int, out: DoubleArray): Boolean {
    if (core == 0L) return false
    val x = min(max(unitX, 0.0), headX)
    val y = ChartCore.pathY(core, series, x)
    if (!y.isFinite()) return false
    val low = frame[ChartCore.FRAME_MIN]
    val high = frame[ChartCore.FRAME_MAX]
    val half = high / 2 - low / 2
    out[0] = ChartCore.liveTimeAt(core, x, headX)
    // The value at that height in halves, finite for any finite domain.
    out[1] = (high / 2 - y * half) * 2
    out[2] = y
    return true
  }

  /** Ticks of the domain the live line eases toward, into `out`; returns how many. */
  fun liveTicks(out: DoubleArray): Int {
    val count = ChartCore.ticksOf(
      frame[ChartCore.FRAME_TARGET_MIN],
      frame[ChartCore.FRAME_TARGET_MAX],
      if (config.gridTicks > 0) config.gridTicks else 4.0,
      tickOut,
    )
    val n = min(min(count, tickOut.size), out.size)
    tickOut.copyInto(out, 0, 0, n)
    return n
  }

  /**
   * Builds one live series ending at its head into `line` (and `area`) and writes the head in view
   * pixels into `head`, from the same numbers the path ends on. False when the series has no head.
   */
  fun buildLivePaths(series: Int, headX: Double, w: Float, h: Float, line: Path, area: Path?, baseline: Float, head: FloatArray): Boolean {
    line.rewind()
    area?.rewind()
    head[0] = Float.NaN
    head[1] = Float.NaN
    if (core == 0L) return false
    val pixels = max(w.toDouble(), 1.0)
    var length = ChartCore.buildLive(core, series, headX, pixels, pathOut, headOut)
    if (length > pathOut.size) {
      pathOut = FloatArray(length + length / 2)
      length = ChartCore.copyPath(core, series, pathOut)
    }
    fill(length, w, h, line, area, baseline)
    if (!headOut[0].isFinite() || !headOut[1].isFinite()) return false
    head[0] = headOut[0] * w
    head[1] = headOut[1] * h
    return true
  }

  /** The loading placeholder at chart-clock `time`, scaled into `line`. */
  fun placeholder(time: Double, w: Float, h: Float, line: Path) {
    line.rewind()
    if (core == 0L) return
    var length = ChartCore.placeholder(core, time, pathOut)
    if (length > pathOut.size) {
      pathOut = FloatArray(length + length / 2)
      length = ChartCore.placeholder(core, time, pathOut)
    }
    fill(length, w, h, line, null, 1f)
  }

  /** Updates `view` for a still plot `pixels` wide. */
  fun updateView(pixels: Double): SampleView {
    val first = firstIndex
    val last = lastIndex
    val total = count
    val visible = if (config.visibleSamples > 0) config.visibleSamples.toLong() else total
    val span = max(visible - 1, 1L).toDouble()
    view.span = span
    view.start = if (config.visibleSamples > 0 && total > visible) last - span else first.toDouble()
    view.min = shownMin
    view.max = shownMax
    view.pixels = max(pixels, 1.0)
    return view
  }

  fun value(series: Int, index: Long): Double = if (core == 0L) Double.NaN else ChartCore.value(core, series, index)

  fun nearest(unitX: Double): Long = if (core == 0L) -1 else ChartCore.nearest(core, view.start, view.span, unitX)

  /** Ticks of the data's domain, written into `out`; returns how many. */
  fun ticks(out: DoubleArray): Int {
    if (core == 0L) return 0
    val count = ChartCore.ticks(core, tickOut)
    val n = min(min(count, tickOut.size), out.size)
    tickOut.copyInto(out, 0, 0, n)
    return n
  }

  /** Builds one series for `view` and fills `line` (and `area`, closed to `baseline` in unit y). */
  fun buildPaths(series: Int, w: Float, h: Float, line: Path, area: Path?, baseline: Float) {
    line.rewind()
    area?.rewind()
    if (core == 0L) return
    var length = ChartCore.build(core, series, view.start, view.span, view.min, view.max, view.pixels, pathOut)
    if (length > pathOut.size) {
      pathOut = FloatArray(length + length / 2)
      length = ChartCore.copyPath(core, series, pathOut)
    }
    fill(length, w, h, line, area, baseline)
  }

  /** The last point the latest `fill` drew, in view pixels: where that line ends. */
  var pathEndX = Float.NaN
    private set
  var pathEndY = Float.NaN
    private set

  /** Scales `length` numbers of path data in `pathOut` into `line` and `area`. Allocates nothing. */
  private fun fill(length: Int, w: Float, h: Float, line: Path, area: Path?, baseline: Float) {
    val data = pathOut
    val floor = baseline * h
    var runStartX = Float.NaN
    var lastX = Float.NaN
    var lastY = Float.NaN
    var index = 0
    while (index < length) {
      when (data[index]) {
        ChartCore.MOVE -> {
          if (index + 2 >= length) break
          if (area != null && !runStartX.isNaN()) closeArea(area, runStartX, lastX, floor)
          val x = data[index + 1] * w
          val y = data[index + 2] * h
          line.moveTo(x, y)
          area?.moveTo(x, y)
          runStartX = x
          lastX = x
          lastY = y
          index += 3
        }
        ChartCore.LINE -> {
          if (index + 2 >= length) break
          lastX = data[index + 1] * w
          lastY = data[index + 2] * h
          line.lineTo(lastX, lastY)
          area?.lineTo(lastX, lastY)
          index += 3
        }
        else -> {
          if (index + 6 >= length) break
          lastX = data[index + 5] * w
          lastY = data[index + 6] * h
          line.cubicTo(data[index + 1] * w, data[index + 2] * h, data[index + 3] * w, data[index + 4] * h, lastX, lastY)
          area?.cubicTo(data[index + 1] * w, data[index + 2] * h, data[index + 3] * w, data[index + 4] * h, lastX, lastY)
          index += 7
        }
      }
    }
    if (area != null && !runStartX.isNaN()) closeArea(area, runStartX, lastX, floor)
    pathEndX = lastX
    pathEndY = lastY
  }

  private fun closeArea(area: Path, startX: Float, lastX: Float, floor: Float) {
    area.lineTo(lastX, floor)
    area.lineTo(startX, floor)
    area.close()
  }

  /** Peaks and means of the accessibility bins over the kept samples of the first series. */
  fun refreshBins() {
    val count = config.accessibilityBins
    if (core == 0L || count <= 0 || isEmpty) {
      binPeaks = LongArray(0)
      binMeans = DoubleArray(0)
      return
    }
    if (binsRevision == revision) return
    val summaries = DoubleArray(count * 3)
    val peaks = LongArray(count)
    val made = ChartCore.bins(core, 0, firstIndex, lastIndex, count, summaries, peaks)
    binPeaks = peaks.copyOf(made)
    binMeans = DoubleArray(made) { summaries[it * 3 + 2] }
    binsRevision = revision
  }

  /** min, max, mean and peak index of `count` equal ranges of the kept samples of a series. */
  fun summary(series: Int, count: Int): DoubleArray {
    if (core == 0L || count <= 0 || isEmpty) return DoubleArray(0)
    val summaries = DoubleArray(count * 3)
    val peaks = LongArray(count)
    val made = ChartCore.bins(core, series, firstIndex, lastIndex, count, summaries, peaks)
    return DoubleArray(made * 4) { at ->
      val bin = at / 4
      if (at % 4 == 3) peaks[bin].toDouble() else summaries[bin * 3 + at % 4]
    }
  }

  /** The bin a sample index falls in, the same equal split the core makes. */
  fun binOf(index: Long): Int {
    val count = config.accessibilityBins
    val total = this.count
    if (count <= 0 || total <= 0) return -1
    val bins = min(count.toLong(), total)
    val offset = index - firstIndex
    if (offset < 0 || offset >= total) return -1
    var bin = min(bins - 1, offset * bins / total)
    while (bin > 0 && offset < bin * total / bins) bin--
    while (bin < bins - 1 && offset >= (bin + 1) * total / bins) bin++
    return bin.toInt()
  }
}
