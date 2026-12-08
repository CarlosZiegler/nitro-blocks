package com.margelo.nitro.uikit

import android.graphics.Color
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.LayoutNode
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * The chart host. Props arrive one by one; `afterUpdate` hands the canvas a new model only when
 * `revision` moved, so a selection or color change never restarts an animation.
 */
class HybridNativeChartView private constructor(
  private val canvas: ChartCanvasView,
  override val nativeState: ViewState,
) : HybridNativeChartViewSpec(), NativeView, ViewOperations by nativeState {
  /** The drawing surface, for the benchmarks. */
  internal val canvasView: ChartCanvasView get() = canvas

  override var mark: String = "line"
  override var revision: Double = -1.0
  private var appliedRevision: Double = -1.0

  override var paths: DoubleArray = DoubleArray(0)
  override var pathOffsets: DoubleArray = DoubleArray(0)
  override var areaFill: Double = 0.0
  override var areaOpacity: Double = 0.24
  override var baseline: Double = 1.0
  override var strokeWidth: Double = 2.0
  override var seriesDashes: DoubleArray = DoubleArray(0)
  override var pointX: DoubleArray = DoubleArray(0)
  override var pointY: DoubleArray = DoubleArray(0)
  override var markers: DoubleArray = DoubleArray(0)
  override var endDot: Boolean = false
  override var pulse: Boolean = false
  override var shift: Double = 0.0
  override var shiftDuration: Double = 0.0

  override var source: String = "geometry"
  override var seriesCount: Double = 1.0
  override var capacity: Double = 0.0
  override var curve: String = "monotone"
  override var reduction: String = "auto"
  override var visibleSamples: Double = 0.0
  override var domainMin: Double = Double.NaN
  override var domainMax: Double = Double.NaN
  override var gridTicks: Double = 0.0
  override var sampleInterval: Double = 0.0
  override var accessibilityBins: Double = 0.0
  override var selectInterval: Double = 0.0
  override var onDomain: Callback<(min: Double, max: Double) -> Unit>? = null
    set(value) {
      field = value
      // Domain changes happen inside `samplesChanged`; tell JavaScript after that call returns.
      canvas.samples.onDomain = value?.let { callback ->
        { min, max -> canvas.post { runCatching { callback.callSync(min, max) } } }
      }
    }
  override var samplesHandle: Double = 0.0
  // A live line (`sampleInterval` above 0) scrolls by the chart clock; see `LiveLine`.
  override var liveWindow: Double = 0.0
  override var liveSmoothing: Double = 0.08
  override var livePaused: Boolean = false
  override var liveExaggerate: Boolean = false
  override var liveMomentum: String = "off"
  override var momentumArrows: Boolean = false
  override var momentumColor: Array<String> = emptyArray()
  override var positiveColor: Double? = null
  override var negativeColor: Double? = null
  override var badge: String = "none"
  override var badgeText: String = ""
  override var badgeColor: Double? = null
  override var badgeTail: Boolean = true
  override var valueGuide: Boolean = false
  override var referenceValue: Double = Double.NaN
  override var referenceLabel: String = ""
  override var placeholder: String = "none"
  override var emptyText: String = ""
  override var textColor: Double? = null
  override var scrubLabel: String = ""
    set(value) {
      field = value
      // Straight to the canvas: the label follows the finger without waiting for an update.
      canvas.setScrubLabel(value)
    }
  override var onScrub: Callback<(time: Double, value: Double, phase: String) -> Unit>? = null
    set(value) {
      field = value
      canvas.onScrub = value?.let { callback ->
        { time, sample, phase -> runCatching { callback.callSync(time, sample, phase) } }
      }
    }

  override var seriesHidden: DoubleArray = DoubleArray(0)
  override var scrubFade: Double = 1.0
  override var edgeFade: Double = 0.0
  override var barCorner: String = "round"
  override var gridDash: Double = 0.0

  override fun samplesChanged(series: Double, appended: Double) {
    applySamplesConfig()
    canvas.samplesChanged(series.toInt(), appended.toInt())
  }

  private fun applyLive() {
    val momentum = liveMomentum != "off"
    val settings = LiveSettings(
      window = if (liveWindow > 0 && liveWindow.isFinite()) liveWindow else 30.0,
      smoothing = if (liveSmoothing.isFinite()) liveSmoothing.coerceIn(0.0, 1.0) else 0.08,
      exaggerate = liveExaggerate,
      paused = livePaused,
      momentum = liveMomentum,
      pulse = pulse && endDot,
      loading = placeholder == "loading",
      hiddenSeries = seriesHidden.take(8).foldIndexed(0) { index, mask, hidden ->
        if (hidden == 1.0) mask or (1 shl index) else mask
      },
    )
    val style = LiveStyle(
      dot = endDot,
      pulse = pulse,
      arrows = momentumArrows && momentum,
      tintBadge = momentumColor.contains("badge") && momentum,
      tintLine = momentumColor.contains("line") && momentum,
      badge = badge,
      badgeTail = badgeTail,
      badgeText = badgeText,
      valueGuide = valueGuide,
      referenceValue = referenceValue,
      referenceLabel = referenceLabel,
      referenceColor = referenceColor?.rgbaToArgb() ?: DEFAULT_GUIDE,
      placeholder = placeholder,
      emptyText = emptyText,
      badgeColor = badgeColor?.rgbaToArgb(),
      positiveColor = positiveColor?.rgbaToArgb() ?: DEFAULT_POSITIVE,
      negativeColor = negativeColor?.rgbaToArgb() ?: DEFAULT_NEGATIVE,
      textColor = textColor?.rgbaToArgb() ?: DEFAULT_GUIDE,
    )
    canvas.configureLive(settings, style)
  }

  override fun sampleSummary(series: Double, bins: Double): DoubleArray =
    canvas.samples.summary(series.toInt(), bins.toInt().coerceIn(0, 256))

  override fun sampleAt(series: Double, index: Double): Double = canvas.samples.value(series.toInt(), index.toLong())

  private fun applySamplesConfig() {
    canvas.configureSamples(
      SamplesConfig(
        seriesCount = seriesCount.toInt().coerceAtLeast(1),
        capacity = capacity.toInt().coerceAtLeast(0),
        curve = curve,
        reduction = reduction,
        visibleSamples = visibleSamples.toInt().coerceAtLeast(0),
        domainMin = if (domainMin.isFinite()) domainMin else Double.NaN,
        domainMax = if (domainMax.isFinite()) domainMax else Double.NaN,
        gridTicks = gridTicks,
        sampleInterval = sampleInterval.coerceAtLeast(0.0),
        accessibilityBins = accessibilityBins.toInt().coerceAtLeast(0),
      ),
      samplesHandle,
    )
  }

  override var bars: DoubleArray = DoubleArray(0)
  override var orientation: String = "vertical"
  override var barRadius: Double = 6.0
  override var slots: DoubleArray = DoubleArray(0)

  override var segments: DoubleArray = DoubleArray(0)
  override var ringThickness: Double = 14.0
  override var ringGap: Double = 3.0
  override var ringSweep: Double = 1.0

  override var gridY: DoubleArray = DoubleArray(0)
  override var gridX: DoubleArray = DoubleArray(0)
  override var references: DoubleArray = DoubleArray(0)
  override var bands: DoubleArray = DoubleArray(0)

  override var seriesColors: DoubleArray = DoubleArray(0)
  override var trackColor: Double? = null
  override var gridColor: Double? = null
  override var referenceColor: Double? = null
  override var bandColor: Double? = null
  override var crosshairColor: Double? = null
  override var haloColor: Double? = null

  override var selectedIndex: Double = -1.0
  /** Moves after each selection a person made here; the update re-applies `selectedIndex`. */
  override var selectionRevision: Double = 0.0
  override var interaction: String = "none"
  override var dimOpacity: Double = 0.35
  override var onSelect: Callback<(index: Double, x: Double, phase: String) -> Unit>? = null
    set(value) {
      field = value
      // Touch events already run on the JavaScript looper; report a throwing handler, keep the gesture.
      canvas.onSelect = value?.let { callback ->
        { index, x, phase -> runCatching { callback.callSync(index.toDouble(), x.toDouble(), phase) } }
      }
    }

  override var animateEntry: Boolean = true
  override var revealDuration: Double = 0.9
  override var changeDuration: Double = 0.45
  override var stagger: Double = 0.04
  override var reducedMotion: Boolean = false

  override var label: String = ""
  override var summary: String = ""
  override var pointLabels: Array<String> = emptyArray()
  // TalkBack has no Audio Graph equivalent; these feed the iOS chart descriptor only.
  override var seriesNames: Array<String> = emptyArray()
  override var categoryLabels: Array<String> = emptyArray()
  override var values: DoubleArray = DoubleArray(0)
  override var valueMin: Double = 0.0
  override var valueMax: Double = 1.0

  init {
    nativeState.bind(this)
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    canvas.reducedMotion = reducedMotion
    canvas.animateEntry = animateEntry
    canvas.revealDuration = revealDuration.coerceAtLeast(0.0)
    canvas.changeDuration = changeDuration.coerceAtLeast(0.0)
    canvas.stagger = stagger.coerceAtLeast(0.0)
    canvas.trackColor = trackColor?.rgbaToArgb() ?: DEFAULT_TRACK
    canvas.gridColor = gridColor?.rgbaToArgb() ?: DEFAULT_GRID
    canvas.referenceColor = referenceColor?.rgbaToArgb() ?: DEFAULT_GUIDE
    canvas.bandColor = bandColor?.rgbaToArgb() ?: DEFAULT_TRACK
    canvas.crosshairColor = crosshairColor?.rgbaToArgb() ?: DEFAULT_GUIDE
    canvas.haloColor = haloColor?.rgbaToArgb() ?: Color.WHITE
    canvas.dimOpacity = dimOpacity.toFloat()
    canvas.spokenLabel = label
    canvas.summary = summary
    canvas.pointLabels = pointLabels
    canvas.interaction = interaction
    canvas.source = source
    canvas.selectInterval = selectInterval.coerceAtLeast(0.0)
    canvas.scrubFade = scrubFade.toFloat().coerceIn(0f, 1f)
    canvas.edgeFade = edgeFade.toFloat().coerceAtLeast(0f)
    canvas.gridDash = gridDash.toFloat().coerceAtLeast(0f)
    canvas.setSeriesHidden(BooleanArray(seriesHidden.size) { seriesHidden[it] == 1.0 })
    if (source == "samples") {
      applySamplesConfig()
      applyLive()
    } else {
      canvas.samples.configure(SamplesConfig(), 0.0)
    }
    canvas.contentDescription = label

    if (revision != appliedRevision) {
      appliedRevision = revision
      val model = ChartModel()
      model.mark = mark
      model.paths = paths
      model.pathOffsets = pathOffsets
      model.areaFill = areaFill.toInt()
      model.areaOpacity = areaOpacity
      model.baseline = baseline
      model.strokeWidth = strokeWidth.toFloat()
      model.seriesDashes = seriesDashes
      model.pointX = pointX
      model.pointY = pointY
      model.markers = markers
      model.endDot = endDot
      model.pulse = pulse
      model.shift = shift
      model.shiftDuration = shiftDuration
      model.bars = bars
      model.vertical = orientation != "horizontal"
      model.squircle = barCorner == "squircle"
      model.barRadius = barRadius.toFloat()
      model.slots = slots
      model.segments = segments
      model.ringThickness = ringThickness.toFloat()
      model.ringGap = ringGap.toFloat()
      model.ringSweep = ringSweep
      model.gridY = gridY
      model.gridX = gridX
      model.references = references
      model.bands = bands
      model.seriesColors = IntArray(seriesColors.size) { seriesColors[it].rgbaToArgb() }
      canvas.apply(model)
    }
    canvas.applySelection(selectedIndex.toInt())
    canvas.refresh()
  }

  companion object : HybridNativeChartViewSpec.Companion {
    private const val DEFAULT_TRACK = 0x14000000
    private const val DEFAULT_GRID = 0x1F000000
    private const val DEFAULT_GUIDE = -0x67000000 // 0x99000000
    private const val DEFAULT_POSITIVE = -0xcb38a7 // 0xFF34C759
    private const val DEFAULT_NEGATIVE = -0xc4d0 // 0xFFFF3B30

    override fun constructor(): HybridNativeChartView {
      val canvas = ChartCanvasView(AndroidHost.context)
      // The chart fills the size its layout gives it; it has no intrinsic size.
      val measure = LayoutNode.Measure { width, widthMode, height, heightMode ->
        fun axis(limit: Float, mode: Int): Float = if (mode == 0 || !limit.isFinite()) 0f else limit
        val measuredWidth = axis(width, widthMode)
        val measuredHeight = axis(height, heightMode)
        (measuredWidth.toRawBits().toLong() shl 32) or (measuredHeight.toRawBits().toLong() and 0xffffffffL)
      }
      return HybridNativeChartView(canvas, ViewState(canvas, measure))
    }
  }
}
