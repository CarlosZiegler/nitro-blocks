package com.margelo.nitro.uikit

import android.os.Build
import android.os.Debug
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.util.Log
import android.view.Choreographer
import android.view.FrameMetrics
import android.view.Window
import com.margelo.nitro.renderer.AndroidHost
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Frame, scrub, draw and memory measurements for the example app's chart benchmarks. */
class HybridChartBenchmark : HybridChartBenchmarkSpec() {
  private var frames: FrameRecorder? = null
  private var scrub: ScrubDriver? = null
  private var probe: TipProbe? = null
  private var mark = 0L

  override fun startFrames() {
    frames?.stop()
    frames = FrameRecorder().also { it.start() }
  }

  override fun stopFrames(): String {
    val recorder = frames ?: return "{}"
    recorder.stop()
    frames = null
    return recorder.report()
  }

  override fun startScrub(target: HybridNativeChartViewSpec, seconds: Double): Boolean {
    val host = target as? HybridNativeChartView ?: return false
    if (host.canvasView.width <= 0) return false
    scrub?.stop()
    scrub = ScrubDriver(host.canvasView, max(seconds, 0.1)).also { it.start() }
    return true
  }

  override fun scrubResult(): String {
    val driver = scrub ?: return ""
    val result = driver.result ?: return ""
    scrub = null
    return result
  }

  override fun startTipProbe(target: HybridNativeChartViewSpec, seconds: Double): Boolean {
    val host = target as? HybridNativeChartView ?: return false
    if (!host.canvasView.liveMode) return false
    probe?.stop()
    probe = TipProbe(host.canvasView, max(seconds, 0.1)).also { it.start() }
    return true
  }

  override fun tipProbeResult(): String {
    val current = probe ?: return ""
    val result = current.result ?: return ""
    probe = null
    return result
  }

  override fun markStart() {
    mark = SystemClock.uptimeNanos()
  }

  override fun drawMs(target: HybridNativeChartViewSpec): Double {
    val host = target as? HybridNativeChartView ?: return -1.0
    val drawn = host.canvasView.lastDrawAt
    if (drawn <= 0L || mark <= 0L) return -1.0
    return (drawn - mark) / 1e6
  }

  override fun memoryMB(): Double {
    val info = Debug.MemoryInfo()
    Debug.getMemoryInfo(info)
    return info.totalPss / 1024.0
  }

  override fun log(message: String) {
    Log.i("ChartBench", message)
  }

  companion object : HybridChartBenchmarkSpec.Companion {
    override fun constructor(): HybridChartBenchmark = HybridChartBenchmark()
  }
}

internal object BenchmarkStats {
  fun summary(values: List<Double>): JSONObject {
    val result = JSONObject()
    if (values.isEmpty()) return result.put("count", 0)
    val sorted = values.sorted()
    fun at(fraction: Double) = sorted[min(sorted.size - 1, ((sorted.size - 1) * fraction).roundToInt())]
    return result
      .put("count", sorted.size)
      .put("mean", sorted.average())
      .put("p50", at(0.5))
      .put("p95", at(0.95))
      .put("p99", at(0.99))
      .put("max", sorted.last())
  }

  /** Frames that skipped one or more vsyncs, from the intervals between frame callbacks. */
  fun dropped(intervals: List<Double>, budget: Double): Int {
    var dropped = 0
    for (interval in intervals) if (interval > budget * 1.5) dropped += (interval / budget).roundToInt() - 1
    return dropped
  }

  fun budgetMs(): Double {
    val rate = runCatching { AndroidHost.activity.display?.refreshRate }.getOrNull() ?: 60f
    return 1000.0 / max(rate.toDouble(), 1.0)
  }
}

/**
 * Records vsync intervals on the main thread and, from the window's frame metrics, how long each
 * frame took from input to GPU completion.
 */
internal class FrameRecorder : Choreographer.FrameCallback {
  private var running = false
  private var last = 0L
  private val intervals = ArrayList<Double>()
  private val totals = ArrayList<Double>()
  private var missed = 0
  private var thread: HandlerThread? = null
  private var window: Window? = null
  private val metrics = Window.OnFrameMetricsAvailableListener { _, frame, _ ->
    val total = frame.getMetric(FrameMetrics.TOTAL_DURATION) / 1e6
    synchronized(totals) {
      totals.add(total)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val deadline = frame.getMetric(FrameMetrics.DEADLINE) / 1e6
        if (deadline > 0 && total > deadline) missed++
      }
    }
  }

  fun start() {
    running = true
    Choreographer.getInstance().postFrameCallback(this)
    val handler = HandlerThread("ChartBenchFrames").also { it.start() }
    thread = handler
    window = runCatching { AndroidHost.activity.window }.getOrNull()
    window?.addOnFrameMetricsAvailableListener(metrics, Handler(handler.looper))
  }

  fun stop() {
    running = false
    runCatching { window?.removeOnFrameMetricsAvailableListener(metrics) }
    thread?.quitSafely()
    thread = null
  }

  override fun doFrame(frameTimeNanos: Long) {
    if (!running) return
    if (last > 0) intervals.add((frameTimeNanos - last) / 1e6)
    last = frameTimeNanos
    Choreographer.getInstance().postFrameCallback(this)
  }

  fun report(): String {
    val budget = BenchmarkStats.budgetMs()
    val result = BenchmarkStats.summary(intervals)
    synchronized(totals) {
      result.put("frameTime", BenchmarkStats.summary(totals))
      result.put("missedDeadline", missed)
    }
    return result
      .put("dropped", BenchmarkStats.dropped(intervals, budget))
      .put("refreshRate", (1000 / budget).roundToInt())
      .toString()
  }
}

/**
 * A finger that never stops: one scrub move per vsync, sweeping across the chart once a second.
 * Each move's main-thread time covers the canvas update and the drawing it causes.
 */
internal class ScrubDriver(private val canvas: ChartCanvasView, private val seconds: Double) : Choreographer.FrameCallback {
  private var running = false
  private var begin = 0L
  private var last = 0L
  private val work = ArrayList<Double>()
  private val draw = ArrayList<Double>()
  private val intervals = ArrayList<Double>()
  private val frames = FrameRecorder()
  @Volatile var result: String? = null
    private set

  fun start() {
    running = true
    frames.start()
    Choreographer.getInstance().postFrameCallback(this)
  }

  fun stop() {
    running = false
    frames.stop()
  }

  override fun doFrame(frameTimeNanos: Long) {
    if (!running) return
    if (begin == 0L) begin = frameTimeNanos
    if (last > 0) intervals.add((frameTimeNanos - last) / 1e6)
    last = frameTimeNanos
    val elapsed = (frameTimeNanos - begin) / 1e9
    val phase = elapsed % 2
    val fraction = if (phase < 1) phase else 2 - phase
    val x = ((0.02 + fraction * 0.96) * canvas.width).toFloat()
    val started = SystemClock.uptimeNanos()
    if (elapsed >= seconds) {
      canvas.benchmarkTrack(x, "end")
      finish()
      return
    }
    canvas.benchmarkTrack(x, if (work.isEmpty()) "begin" else "move")
    work.add((SystemClock.uptimeNanos() - started) / 1e6)
    canvas.lastDrawNanos.takeIf { it > 0 }?.let { draw.add(it / 1e6) }
    Choreographer.getInstance().postFrameCallback(this)
  }

  private fun finish() {
    stop()
    val budget = BenchmarkStats.budgetMs()
    result = JSONObject()
      .put("moves", work.size)
      .put("work", BenchmarkStats.summary(work))
      .put("draw", BenchmarkStats.summary(draw))
      .put("frames", BenchmarkStats.summary(intervals))
      .put("frameMetrics", JSONObject(frames.report()))
      .put("dropped", BenchmarkStats.dropped(intervals, budget))
      .put("refreshRate", (1000 / budget).roundToInt())
      .put("ok", true)
      .toString()
  }
}

/**
 * The tip acceptance probe: on every draw of the live line it records where the line's path ended
 * and the centers the dot and the pulse ring were drawn at, and keeps the distances (in pixels).
 */
internal class TipProbe(private val canvas: ChartCanvasView, private val seconds: Double) : Choreographer.FrameCallback, TipSink {
  private var running = false
  private var begin = 0L
  private var last = 0L
  private var frames = 0
  private var maxSeries = 0
  private var distances = DoubleArray(1024)
  private var distanceCount = 0
  private var ringDistances = DoubleArray(1024)
  private var ringCount = 0
  private val intervals = ArrayList<Double>()
  @Volatile var result: String? = null
    private set

  fun start() {
    running = true
    canvas.tipSink = this
    Choreographer.getInstance().postFrameCallback(this)
  }

  fun stop() {
    running = false
    if (canvas.tipSink === this) canvas.tipSink = null
    Choreographer.getInstance().removeFrameCallback(this)
  }

  override fun record(heads: Int, dotDistance: Double, ringDistance: Double) {
    if (!running) return
    frames++
    if (heads == 0) return
    maxSeries = max(maxSeries, heads)
    if (distanceCount == distances.size) distances = distances.copyOf(distances.size * 2)
    distances[distanceCount++] = dotDistance
    if (ringDistance.isNaN()) return
    if (ringCount == ringDistances.size) ringDistances = ringDistances.copyOf(ringDistances.size * 2)
    ringDistances[ringCount++] = ringDistance
  }

  override fun doFrame(frameTimeNanos: Long) {
    if (!running) return
    if (begin == 0L) begin = frameTimeNanos
    if (last > 0) intervals.add((frameTimeNanos - last) / 1e6)
    last = frameTimeNanos
    if (!canvas.isAttachedToWindow) {
      finish(false)
      return
    }
    if ((frameTimeNanos - begin) / 1e9 >= seconds) {
      finish(true)
      return
    }
    Choreographer.getInstance().postFrameCallback(this)
  }

  private fun finish(ok: Boolean) {
    stop()
    val sorted = distances.copyOf(distanceCount).also { it.sort() }
    val p99 = if (sorted.isEmpty()) 0.0 else sorted[min(sorted.size - 1, ((sorted.size - 1) * 0.99).roundToInt())]
    var ringMax = 0.0
    for (index in 0 until ringCount) ringMax = max(ringMax, ringDistances[index])
    // The median vsync interval: the rate the display ran at while probing.
    val budget = if (intervals.isEmpty()) BenchmarkStats.budgetMs() else intervals.sorted()[intervals.size / 2]
    result = JSONObject()
      .put("frames", frames)
      .put("withHead", distanceCount)
      .put("maxSeries", maxSeries)
      .put("maxDistance", if (sorted.isEmpty()) 0.0 else sorted.last())
      .put("p99Distance", p99)
      .put("maxPulseDistance", ringMax)
      .put("pulseFrames", ringCount)
      .put("refreshRate", (1000 / max(budget, 1.0)).roundToInt())
      .put("ok", ok)
      .toString()
  }
}
