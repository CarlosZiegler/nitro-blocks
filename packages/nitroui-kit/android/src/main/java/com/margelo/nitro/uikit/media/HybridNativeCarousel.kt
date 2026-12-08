package com.margelo.nitro.uikit

import android.content.Context
import android.graphics.Canvas
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.OverScroller
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The carousel's scrolling strip. React lays the mounted items out at their content positions;
 * this view owns the touch, the snap, the spring, autoplay, the scale and parallax effects, the
 * position linked page indicators follow and TalkBack adjustment. JavaScript hears only discrete
 * events. Offsets are kept in points and converted to pixels at the edges.
 */
internal class CarouselStrip(context: Context) : NitroViewGroup(context) {
  var snapOffsets = FloatArray(0)
  var cycleLength = 0f
  var virtualCount = 0
  var contentLength = 0f
  var restingIndex = 0
  var forcedRtl: Boolean? = null
    set(value) { field = value; updateMirroring() }
  var effect = CarouselEffectKind.NONE
    set(value) { field = value; updateEffects() }
  var effectIntensity = 1f
  var pageSnap = true
  var autoplayInterval = 0.0
    set(value) { if (field != value) { field = value; scheduleAutoplay() } }
  var reducedMotion = false
    set(value) {
      field = value
      if (value && spring.isRunning) {
        spring.stop()
        setOffset(snap(currentIndex))
      }
      updateEffects()
    }
  var springDuration = 0.45
  var springDamping = 1.0
  var adjustable = true
    set(value) { field = value; updateAccessibility() }
  var label = ""
    set(value) { field = value; updateAccessibility() }
  var values: Array<String> = emptyArray()
    set(value) { field = value; updateAccessibility() }
  var hint: String? = null
  var linkId = ""
    set(value) {
      if (field == value) return
      StripLinks.retire(field)
      field = value
      publishPosition()
    }

  var onIndexChange: ((Int, CarouselMoveReason) -> Unit)? = null
  var onVisibleRangeChange: ((Int, Int) -> Unit)? = null
  var onViewportChange: ((Float, Float) -> Unit)? = null
  var onSettle: ((Int) -> Unit)? = null
  var onActivate: (() -> Unit)? = null

  private val density = resources.displayMetrics.density
  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
  private val minFling = ViewConfiguration.get(context).scaledMinimumFlingVelocity
  private val maxFling = ViewConfiguration.get(context).scaledMaximumFlingVelocity
  private val predictor = OverScroller(context)
  private val spring = MediaSpring { setOffset(it) }
  private val handler = Handler(Looper.getMainLooper())
  private val autoplay = Runnable { advance() }
  private var velocityTracker: VelocityTracker? = null
  private var downX = 0f
  private var downY = 0f
  private var lastX = 0f
  private var dragging = false
  private var touching = false
  private var dragStartIndex = 0
  private var offset = 0f
  private var reportedRange: Pair<Int, Int>? = null
  private var reportedViewport = 0 to 0
  private var applied: List<Any>? = null
  private var mirrored = false
  var currentIndex = 0
    private set

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
    isFocusable = true
  }

  // Geometry

  private val itemCount get() = snapOffsets.size
  private val maxOffset get() = max(contentLength - width / density, 0f)

  fun applyGeometry() {
    val next = listOf(snapOffsets.toList(), cycleLength, virtualCount, contentLength)
    val changed = applied != next
    applied = next
    if (!changed || virtualCount <= 0) return
    // A move cut short by the new layout lands at once, so it still reports its settle.
    val interrupted = spring.isRunning
    spring.stop()
    currentIndex = clamp(restingIndex)
    setOffset(snap(currentIndex))
    reportedRange = null
    reportVisibleRange()
    if (interrupted) settled() else scheduleAutoplay()
    updateAccessibility()
  }

  fun snap(index: Int): Float {
    val count = itemCount
    if (count == 0) return 0f
    val item = ((index % count) + count) % count
    val cycle = floor(index.toDouble() / count).toFloat()
    return cycle * cycleLength + snapOffsets[item]
  }

  private fun clamp(index: Int) = index.coerceIn(0, max(virtualCount - 1, 0))

  private fun position(at: Float): Float {
    if (virtualCount <= 0) return 0f
    if (at <= snap(0)) return 0f
    var low = 0
    var high = virtualCount - 1
    if (at >= snap(high)) return high.toFloat()
    while (low + 1 < high) {
      val middle = (low + high) / 2
      if (snap(middle) <= at) low = middle else high = middle
    }
    val start = snap(low)
    val end = snap(high)
    return if (end > start) low + (at - start) / (end - start) else low.toFloat()
  }

  private fun nearestIndex(at: Float) = clamp(position(at).roundToInt())

  private fun setOffset(points: Float) {
    offset = points
    val pixels = (points * density).roundToInt()
    if (scrollX != pixels) scrollTo(pixels, 0) else onMoved()
  }

  override fun onScrollChanged(l: Int, t: Int, oldl: Int, oldt: Int) {
    super.onScrollChanged(l, t, oldl, oldt)
    onMoved()
  }

  private fun onMoved() {
    updateEffects()
    publishPosition()
    reportVisibleRange()
  }

  // Layout and drawing

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (w > 0 && (w to h) != reportedViewport) {
      reportedViewport = w to h
      post { onViewportChange?.invoke(w / density, h / density) }
    }
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    super.onLayout(changed, l, t, r, b)
    updateMirroring()
    updateEffects()
  }

  override fun onViewAdded(child: View) {
    super.onViewAdded(child)
    post { updateEffects() }
  }

  override fun onViewRemoved(child: View) {
    super.onViewRemoved(child)
    child.scaleX = 1f
    child.scaleY = 1f
    child.alpha = 1f
    (child as? ViewGroup)?.getChildAt(0)?.translationX = 0f
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    scheduleAutoplay()
    publishPosition()
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    spring.stop()
    touching = false
    dragging = false
    velocityTracker?.recycle()
    velocityTracker = null
    handler.removeCallbacks(autoplay)
    StripLinks.retire(linkId)
  }

  override fun onRtlPropertiesChanged(layoutDirection: Int) {
    super.onRtlPropertiesChanged(layoutDirection)
    updateMirroring()
  }

  /** TalkBack moving focus to an item off screen in `items` mode rests the strip on that item. */
  override fun requestChildRectangleOnScreen(child: View, rectangle: Rect, immediate: Boolean): Boolean {
    if (adjustable || virtualCount <= 0) return super.requestChildRectangleOnScreen(child, rectangle, immediate)
    val center = (child.left + rectangle.exactCenterX()) / density
    val target = nearestIndex(center - width / density / 2f)
    if (target != currentIndex) move(target, !immediate, CarouselMoveReason.ACCESSIBILITY)
    return true
  }

  // The strip clips at its viewport, which moves with the scroll position.
  override fun dispatchDraw(canvas: Canvas) {
    val save = canvas.save()
    canvas.clipRect(scrollX, 0, scrollX + width, height)
    super.dispatchDraw(canvas)
    canvas.restoreToCount(save)
  }

  private fun updateMirroring() {
    val next = forcedRtl ?: (layoutDirection == LAYOUT_DIRECTION_RTL)
    if (next == mirrored) return
    mirrored = next
    // Mirror the strip; each item is mirrored back so its content reads normally.
    scaleX = if (mirrored) -1f else 1f
    updateEffects()
  }

  private fun updateEffects() {
    val viewportCenter = scrollX + width / 2f
    val strength = if (reducedMotion) 0f else effectIntensity.coerceIn(0f, 1f)
    val flip = if (mirrored) -1f else 1f
    for (index in 0 until childCount) {
      val item = getChildAt(index)
      val itemWidth = max(item.width.toFloat(), 1f)
      val distance = ((item.left + item.width / 2f - viewportCenter) / itemWidth).coerceIn(-1.5f, 1.5f)
      var scale = 1f
      var shift = 0f
      var alpha = 1f
      when (effect) {
        CarouselEffectKind.SCALE -> {
          scale = 1f - min(abs(distance), 1f) * 0.12f * strength
          alpha = 1f - min(abs(distance), 1f) * 0.3f * strength
        }
        CarouselEffectKind.PARALLAX -> shift = -distance * itemWidth * 0.3f * strength
        CarouselEffectKind.NONE -> Unit
      }
      item.scaleX = scale * flip
      item.scaleY = scale
      item.alpha = alpha
      (item as? ViewGroup)?.getChildAt(0)?.translationX = if (mirrored) -shift else shift
    }
  }

  // Touch

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) {
      touching = true
      handler.removeCallbacks(autoplay)
    }
    val handled = super.dispatchTouchEvent(event)
    if ((!handled && event.actionMasked == MotionEvent.ACTION_DOWN) ||
      event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
      touching = false
      scheduleAutoplay()
    }
    return handled
  }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    if (!isEnabled || virtualCount <= 1) return false
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
        lastX = event.x
        dragging = false
        // A touch during a move catches the strip where it is.
        if (spring.isRunning) {
          spring.stop()
          beginDrag()
          return true
        }
      }
      MotionEvent.ACTION_MOVE -> {
        val dx = abs(event.x - downX)
        val dy = abs(event.y - downY)
        if (dx > touchSlop && dx > dy) {
          lastX = event.x
          beginDrag()
          return true
        }
      }
    }
    return false
  }

  private fun beginDrag() {
    dragging = true
    dragStartIndex = nearestIndex(offset)
    handler.removeCallbacks(autoplay)
    parent?.requestDisallowInterceptTouchEvent(true)
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (!isEnabled || virtualCount <= 0) return false
    val tracker = velocityTracker ?: VelocityTracker.obtain().also { velocityTracker = it }
    tracker.addMovement(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
        lastX = event.x
        spring.stop()
        return true
      }
      MotionEvent.ACTION_MOVE -> {
        if (!dragging) {
          val dx = abs(event.x - downX)
          if (dx <= touchSlop || dx <= abs(event.y - downY)) return true
          beginDrag()
        }
        val delta = (lastX - event.x) / density
        lastX = event.x
        // Past either end the strip follows the finger at half speed, then springs back.
        val past = offset < 0f || offset > maxOffset
        setOffset(offset + if (past && cycleLength == 0f) delta * 0.5f else delta)
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        tracker.computeCurrentVelocity(1000, maxFling.toFloat())
        val velocity = -tracker.xVelocity
        velocityTracker?.recycle()
        velocityTracker = null
        if (dragging) release(if (event.actionMasked == MotionEvent.ACTION_CANCEL) 0f else velocity)
        dragging = false
      }
    }
    return true
  }

  /** Choose the item to rest on from the release velocity (pixels per second). */
  private fun release(velocity: Float) {
    val target = if (pageSnap) {
      val nearest = nearestIndex(offset)
      if (abs(velocity) > minFling * 4) clamp(dragStartIndex + if (velocity > 0) 1 else -1)
      else nearest.coerceIn(dragStartIndex - 1, dragStartIndex + 1)
    } else {
      predictor.fling((offset * density).roundToInt(), 0, velocity.roundToInt(), 0, Int.MIN_VALUE, Int.MAX_VALUE, 0, 0)
      val projected = predictor.finalX / density
      predictor.forceFinished(true)
      nearestIndex(projected)
    }
    val index = clamp(target)
    if (index != currentIndex) {
      currentIndex = index
      emitIndex(index, CarouselMoveReason.SWIPE)
    }
    animateTo(snap(index), velocity / density)
  }

  private fun animateTo(destination: Float, velocity: Float = 0f) {
    if (reducedMotion || !isAttachedToWindow) {
      spring.stop()
      setOffset(destination)
      settled()
      return
    }
    spring.animate(from = offset, to = destination, velocity = velocity, duration = springDuration, dampingRatio = springDamping) {
      settled()
    }
  }

  private fun settled() {
    val index = currentIndex
    post { onSettle?.invoke(index) }
    scheduleAutoplay()
  }

  /** Move to a repeated-strip index. `reason` reports it; null means JavaScript asked. */
  fun move(to: Int, animated: Boolean, reason: CarouselMoveReason?) {
    if (virtualCount <= 0) return
    val target = clamp(to)
    val changed = target != currentIndex
    currentIndex = target
    if (changed && reason != null) emitIndex(target, reason)
    if (!animated || reducedMotion || !isAttachedToWindow) {
      spring.stop()
      setOffset(snap(target))
      settled()
      return
    }
    val from = nearestIndex(offset)
    if (abs(from - target) > 2) {
      spring.stop()
      setOffset(snap(clamp(target + if (from < target) -1 else 1)))
    }
    animateTo(snap(target))
  }

  private fun emitIndex(index: Int, reason: CarouselMoveReason) {
    updateAccessibility()
    post { onIndexChange?.invoke(index, reason) }
  }

  private fun publishPosition() {
    if (!isAttachedToWindow || itemCount == 0) return
    val count = itemCount
    val loops = cycleLength > 0f
    var progress = position(offset)
    if (loops) {
      progress %= count
      if (progress < 0) progress += count
    }
    StripLinks.publish(linkId, StripPosition(progress, count, loops))
  }

  private fun reportVisibleRange() {
    if (virtualCount <= 0 || width <= 0) return
    val viewport = width / density
    var low = 0
    var high = virtualCount - 1
    val minimum = offset - viewport
    while (low < high) {
      val middle = (low + high) / 2
      if (snap(middle) <= minimum) low = middle + 1 else high = middle
    }
    var last = low
    val maximum = offset + viewport
    while (last + 1 < virtualCount && snap(last + 1) < maximum) last += 1
    val range = low to last
    if (range == reportedRange) return
    reportedRange = range
    post { onVisibleRangeChange?.invoke(range.first, range.second) }
  }

  // Autoplay

  private val screenReaderOn: Boolean
    get() = (context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager)?.isTouchExplorationEnabled == true

  fun scheduleAutoplay() {
    handler.removeCallbacks(autoplay)
    if (autoplayInterval <= 0 || reducedMotion || !isAttachedToWindow || virtualCount <= 1 || touching || dragging || !isEnabled || screenReaderOn) return
    handler.postDelayed(autoplay, (autoplayInterval * 1000).toLong())
  }

  private fun advance() {
    if (touching || dragging || spring.isRunning) {
      scheduleAutoplay()
      return
    }
    move(if (currentIndex + 1 < virtualCount) currentIndex + 1 else 0, true, CarouselMoveReason.AUTOPLAY)
  }

  // Accessibility

  private fun currentValue(): String? {
    val count = itemCount
    if (count == 0 || values.isEmpty()) return null
    val item = ((currentIndex % count) + count) % count
    return values.getOrNull(item)
  }

  fun updateAccessibility() {
    contentDescription = label.ifEmpty { null }
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
    for (index in 0 until childCount) {
      getChildAt(index).importantForAccessibility =
        if (adjustable) IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS else IMPORTANT_FOR_ACCESSIBILITY_AUTO
    }
    if (adjustable && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val value = currentValue()
      if (stateDescription != value) {
        stateDescription = value
      }
    }
  }

  private fun step(delta: Int): Boolean {
    val target = currentIndex + delta
    if (target !in 0 until virtualCount || !isEnabled) return false
    move(target, true, CarouselMoveReason.ACCESSIBILITY)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) currentValue()?.let { announceForAccessibility(it) }
    sendAccessibilityEvent(AccessibilityEvent.TYPE_VIEW_SCROLLED)
    return true
  }

  override fun getAccessibilityClassName(): CharSequence =
    if (adjustable) "android.widget.SeekBar" else "android.widget.HorizontalScrollView"

  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
    super.onInitializeAccessibilityNodeInfo(info)
    info.isScrollable = virtualCount > 1
    if (currentIndex > 0) info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_BACKWARD)
    if (currentIndex < virtualCount - 1) info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_FORWARD)
    if (adjustable) {
      info.rangeInfo = AccessibilityNodeInfo.RangeInfo.obtain(
        AccessibilityNodeInfo.RangeInfo.RANGE_TYPE_INT, 0f, max(itemCount - 1, 0).toFloat(),
        (((currentIndex % max(itemCount, 1)) + max(itemCount, 1)) % max(itemCount, 1)).toFloat(),
      )
      hint?.let { if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) info.hintText = it }
      if (onActivate != null) info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_CLICK)
    }
  }

  override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean = when (action) {
    AccessibilityNodeInfo.ACTION_SCROLL_FORWARD -> step(1)
    AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD -> step(-1)
    AccessibilityNodeInfo.ACTION_CLICK -> onActivate?.let { it(); true } ?: super.performAccessibilityAction(action, arguments)
    else -> super.performAccessibilityAction(action, arguments)
  }
}

class HybridNativeCarousel private constructor(
  private val strip: CarouselStrip,
  override val nativeState: ViewState,
) : HybridNativeCarouselSpec(), NativeView, ViewOperations by nativeState {
  override var snapOffsets: DoubleArray = DoubleArray(0)
  override var cycleLength = 0.0
  override var virtualCount = 0.0
  override var contentLength = 0.0
  override var restingIndex = 0.0
    set(value) { field = value; strip.restingIndex = value.toInt() }
  override var direction = StripDirection.AUTO
    set(value) {
      field = value
      strip.forcedRtl = when (value) {
        StripDirection.AUTO -> null
        StripDirection.LTR -> false
        StripDirection.RTL -> true
      }
    }
  override var effect = CarouselEffectKind.NONE
    set(value) { field = value; strip.effect = value }
  override var effectIntensity = 1.0
    set(value) { field = value; strip.effectIntensity = value.toFloat() }
  override var snap = CarouselSnapKind.PAGE
    set(value) { field = value; strip.pageSnap = value == CarouselSnapKind.PAGE }
  override var autoplayInterval = 0.0
    set(value) { field = value; strip.autoplayInterval = value }
  override var reducedMotion = false
    set(value) { field = value; strip.reducedMotion = value }
  override var springDuration = 0.45
    set(value) { field = value; strip.springDuration = value }
  override var springDamping = 1.0
    set(value) { field = value; strip.springDamping = value }
  override var scrollEnabled = true
    set(value) { field = value; strip.isEnabled = value; strip.scheduleAutoplay() }
  override var accessibilityMode = CarouselAccessibilityKind.ADJUSTABLE
    set(value) { field = value; strip.adjustable = value == CarouselAccessibilityKind.ADJUSTABLE }
  override var accessibilityText = ""
    set(value) { field = value; strip.label = value }
  override var accessibilityValues: Array<String> = emptyArray()
    set(value) { field = value; strip.values = value }
  override var accessibilityHintText: String? = null
    set(value) { field = value; strip.hint = value }
  override var linkId = ""
    set(value) { field = value; strip.linkId = value }
  override var onIndexChange: Callback<(index: Double, reason: CarouselMoveReason) -> Unit>? = null
    set(value) {
      field = value
      strip.onIndexChange = value?.let { callback -> { index, reason -> runCatching { callback.callSync(index.toDouble(), reason) } } }
    }
  override var onVisibleRangeChange: Callback<(first: Double, last: Double) -> Unit>? = null
    set(value) {
      field = value
      strip.onVisibleRangeChange = value?.let { callback -> { first, last -> runCatching { callback.callSync(first.toDouble(), last.toDouble()) } } }
    }
  override var onViewportChange: Callback<(width: Double, height: Double) -> Unit>? = null
    set(value) {
      field = value
      strip.onViewportChange = value?.let { callback -> { width, height -> runCatching { callback.callSync(width.toDouble(), height.toDouble()) } } }
    }
  override var onSettle: Callback<(index: Double) -> Unit>? = null
    set(value) {
      field = value
      strip.onSettle = value?.let { callback -> { index -> runCatching { callback.callSync(index.toDouble()) } } }
    }
  override var onActivate: Callback<() -> Unit>? = null
    set(value) {
      field = value
      strip.onActivate = value?.let { callback -> { runCatching { callback.callSync() } } }
    }

  init {
    nativeState.bind(this)
  }

  override fun scrollToIndex(index: Double, animated: Boolean) {
    strip.move(index.toInt(), animated, null)
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    strip.snapOffsets = FloatArray(snapOffsets.size) { snapOffsets[it].toFloat() }
    strip.cycleLength = cycleLength.toFloat()
    strip.virtualCount = virtualCount.toInt()
    strip.contentLength = contentLength.toFloat()
    strip.applyGeometry()
  }

  override fun appendChild(child: HybridViewSpec) {
    nativeState.appendChild(child)
    strip.updateAccessibility()
  }

  override fun insertBefore(child: HybridViewSpec, beforeChild: HybridViewSpec) {
    nativeState.insertBefore(child, beforeChild)
    strip.updateAccessibility()
  }

  companion object : HybridNativeCarouselSpec.Companion {
    override fun constructor(): HybridNativeCarousel {
      val strip = CarouselStrip(AndroidHost.context)
      return HybridNativeCarousel(strip, ViewState(strip))
    }
  }
}
