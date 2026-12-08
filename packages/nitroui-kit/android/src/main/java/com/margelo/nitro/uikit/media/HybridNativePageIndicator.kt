package com.margelo.nitro.uikit

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.os.Build
import android.os.Bundle
import android.view.MotionEvent
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Page dots drawn on a canvas at a fractional position: each dot is weighted by how close the
 * position is to its page, so the stretched pill or the active color passes between pages
 * continuously. Linked to a carousel it redraws on the strip's frames; otherwise it springs.
 */
internal class PageIndicatorDots(context: Context) : View(context), StripPositionObserver {
  var count = 0
    set(value) { field = value; invalidate() }
  var loops = false
  var stretch = true
    set(value) { field = value; invalidate() }
  var dotSize = 8f
  var activeLength = 22f
  var spacing = 8f
  var activeColor = 0
    set(value) { field = value; invalidate() }
  var inactiveColor = 0
    set(value) { field = value; invalidate() }
  var maxVisible = 7
  var forcedRtl: Boolean? = null
    set(value) { field = value; invalidate() }
  var reducedMotion = false
  var springDuration = 0.3
  var springDamping = 0.86
  var interactive = true
  var label = ""
    set(value) { field = value; updateAccessibility() }
  var values: Array<String> = emptyArray()
    set(value) { field = value; updateAccessibility() }
  var onSelect: ((Int, PageIndicatorSelectReason) -> Unit)? = null
  var linkId = ""
    set(value) {
      if (field == value) return
      StripLinks.stopObserving(field, this)
      linked = false
      field = value
      if (isAttachedToWindow) StripLinks.observe(value, this)
    }

  private val density = resources.displayMetrics.density
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val rect = RectF()
  private var shown = 0f
  /** The page JavaScript selected; an unlinked indicator reports it while the dots still move. */
  private var target = 0f
  private var linked = false
  private val spring = MediaSpring { shown = it; invalidate() }
  private val drawnCenters = ArrayList<Pair<Int, Float>>()

  fun setTarget(target: Float) {
    this.target = target
    if (linked) return
    var from = shown
    val pages = max(count, 1).toFloat()
    if (loops && count > 1) {
      if (target - from > pages / 2) from += pages
      if (from - target > pages / 2) from -= pages
    }
    if (reducedMotion || !isAttachedToWindow) spring.set(target)
    else spring.animate(from = from, to = target, duration = springDuration, dampingRatio = springDamping)
    updateAccessibility()
  }

  override fun stripMoved(position: StripPosition) {
    linked = true
    spring.stop()
    shown = position.progress
    if (position.count != count) count = position.count
    loops = position.loops
    invalidate()
    updateAccessibility()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    StripLinks.observe(linkId, this)
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    StripLinks.stopObserving(linkId, this)
    linked = false
    spring.stop()
  }

  private fun weight(index: Int, position: Float): Float {
    var distance = abs(position - index)
    if (loops && count > 1) distance = min(distance, count - distance)
    return max(0f, 1f - distance)
  }

  private val mirrored get() = forcedRtl ?: (layoutDirection == LAYOUT_DIRECTION_RTL)

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    drawnCenters.clear()
    val pages = max(count, 0)
    if (pages == 0) return
    var position = shown
    if (loops) {
      position %= pages
      if (position < 0) position += pages
    } else {
      position = position.coerceIn(0f, (pages - 1).toFloat())
    }
    val visible = max(1, min(pages, maxVisible))
    val windowStart = if (pages > visible) (position - (visible - 1) / 2f).coerceIn(0f, (pages - visible).toFloat()) else 0f
    val first = max(0, floor(windowStart).toInt() - 1)
    val last = min(pages - 1, ceil(windowStart).toInt() + visible)
    val dot = dotSize * density
    val extra = if (stretch) max(activeLength - dotSize, 0f) * density else 0f
    val gap = spacing * density
    val pitch = dot + gap
    val total = visible * dot + max(visible - 1, 0) * gap + extra
    val originX = (width - total) / 2f
    val midY = height / 2f
    val leadingShift = (windowStart - first) * pitch
    var growthBefore = 0f
    for (index in first..last) {
      val active = weight(index, position)
      val dotWidth = dot + active * extra
      val x = originX + (index - first) * pitch - leadingShift + growthBefore
      growthBefore += active * extra
      val slot = index - windowStart
      var scale = 1f
      val ramp = { distance: Float -> (0.5f + 0.5f * distance).coerceIn(0f, 1f) }
      if (windowStart > 0.01f) scale = min(scale, ramp(slot))
      if (windowStart < pages - visible - 0.01f) scale = min(scale, ramp(visible - 1 - slot))
      if (slot < -0.99f || slot > visible - 0.01f) scale = 0f
      if (scale <= 0f) continue
      val drawnHeight = dot * scale
      val drawnWidth = max(dotWidth - dot * (1 - scale), drawnHeight)
      var left = x + (dotWidth - drawnWidth) / 2f
      if (mirrored) left = width - left - drawnWidth
      rect.set(left, midY - drawnHeight / 2f, left + drawnWidth, midY + drawnHeight / 2f)
      paint.color = blendColors(inactiveColor, activeColor, active)
      canvas.drawRoundRect(rect, drawnHeight / 2f, drawnHeight / 2f, paint)
      drawnCenters.add(index to rect.centerX())
    }
  }

  private val selectedPage: Int
    get() {
      if (count <= 0) return 0
      val rounded = (if (linked) shown else target).roundToInt()
      return ((rounded % count) + count) % count
    }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (!interactive || !isEnabled || count <= 0) return false
    if (event.actionMasked == MotionEvent.ACTION_UP) {
      val nearest = drawnCenters.minByOrNull { abs(it.second - event.x) }?.first ?: return true
      if (nearest != selectedPage) onSelect?.invoke(nearest, PageIndicatorSelectReason.TAP)
      performClick()
    }
    return true
  }

  override fun performClick(): Boolean {
    super.performClick()
    return true
  }

  private fun updateAccessibility() {
    importantForAccessibility = if (label.isEmpty()) IMPORTANT_FOR_ACCESSIBILITY_NO else IMPORTANT_FOR_ACCESSIBILITY_YES
    contentDescription = label.ifEmpty { null }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val value = values.getOrNull(selectedPage)
      if (stateDescription != value) stateDescription = value
    }
  }

  private fun adjust(delta: Int): Boolean {
    if (!interactive || count <= 0) return false
    var page = selectedPage + delta
    if (loops) page = ((page % count) + count) % count
    if (page !in 0 until count) return false
    onSelect?.invoke(page, PageIndicatorSelectReason.ACCESSIBILITY)
    return true
  }

  override fun getAccessibilityClassName(): CharSequence = "android.widget.SeekBar"

  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
    super.onInitializeAccessibilityNodeInfo(info)
    if (count > 0) {
      info.rangeInfo = AccessibilityNodeInfo.RangeInfo.obtain(
        AccessibilityNodeInfo.RangeInfo.RANGE_TYPE_INT, 0f, (count - 1).toFloat(), selectedPage.toFloat(),
      )
    }
    if (interactive) {
      info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_FORWARD)
      info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_BACKWARD)
    }
  }

  override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean = when (action) {
    AccessibilityNodeInfo.ACTION_SCROLL_FORWARD -> adjust(1)
    AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD -> adjust(-1)
    else -> super.performAccessibilityAction(action, arguments)
  }
}

class HybridNativePageIndicator private constructor(
  private val dots: PageIndicatorDots,
  override val nativeState: ViewState,
) : HybridNativePageIndicatorSpec(), NativeView, ViewOperations by nativeState {
  override var count = 0.0
    set(value) { field = value; dots.count = max(value.toInt(), 0) }
  override var progress = 0.0
  override var linkId = ""
    set(value) { field = value; dots.linkId = value }
  override var loops = false
    set(value) { field = value; dots.loops = value }
  override var kind = PageIndicatorKind.STRETCH
    set(value) { field = value; dots.stretch = value == PageIndicatorKind.STRETCH }
  override var dotSize = 8.0
    set(value) { field = value; dots.dotSize = value.toFloat(); dots.invalidate() }
  override var activeLength = 22.0
    set(value) { field = value; dots.activeLength = value.toFloat(); dots.invalidate() }
  override var spacing = 8.0
    set(value) { field = value; dots.spacing = value.toFloat(); dots.invalidate() }
  override var activeColor = 0.0
    set(value) { field = value; dots.activeColor = rgbaToArgb(value) }
  override var inactiveColor = 0.0
    set(value) { field = value; dots.inactiveColor = rgbaToArgb(value) }
  override var maxVisible = 7.0
    set(value) { field = value; dots.maxVisible = max(value.toInt(), 1); dots.invalidate() }
  override var direction = StripDirection.AUTO
    set(value) {
      field = value
      dots.forcedRtl = when (value) {
        StripDirection.AUTO -> null
        StripDirection.LTR -> false
        StripDirection.RTL -> true
      }
    }
  override var reducedMotion = false
    set(value) { field = value; dots.reducedMotion = value }
  override var springDuration = 0.3
    set(value) { field = value; dots.springDuration = value }
  override var springDamping = 0.86
    set(value) { field = value; dots.springDamping = value }
  override var interactive = true
    set(value) { field = value; dots.interactive = value }
  override var accessibilityText = ""
    set(value) { field = value; dots.label = value }
  override var accessibilityValues: Array<String> = emptyArray()
    set(value) { field = value; dots.values = value }
  override var onSelect: Callback<(index: Double, reason: PageIndicatorSelectReason) -> Unit>? = null
    set(value) {
      field = value
      dots.onSelect = value?.let { callback -> { index, reason -> runCatching { callback.callSync(index.toDouble(), reason) } } }
    }

  init {
    nativeState.bind(this)
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    dots.setTarget(progress.toFloat())
  }

  companion object : HybridNativePageIndicatorSpec.Companion {
    override fun constructor(): HybridNativePageIndicator {
      val dots = PageIndicatorDots(AndroidHost.context)
      return HybridNativePageIndicator(dots, ViewState(dots))
    }
  }
}
