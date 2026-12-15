package com.margelo.nitro.uikit

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.view.Choreographer
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import androidx.core.view.AccessibilityDelegateCompat
import androidx.core.view.NestedScrollingParent3
import androidx.core.view.NestedScrollingParentHelper
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import com.margelo.nitro.renderer.NitroViewGroup
import java.util.Collections
import java.util.WeakHashMap
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Something that follows a sheet on every frame: a riding control, the scrim or the handle. */
internal interface SheetObserver {
  /** A scrim makes the content behind the highest detent inaccessible. */
  val dimsContent: Boolean

  fun sheetDidUpdate(sheet: PersistentSheetLayout)
}

/** Why the person moved the sheet, as reported to JavaScript. */
internal enum class SheetReason(val value: String) {
  DRAG("drag"),
  HANDLE("handle"),
  SCRIM("scrim"),
  KEYBOARD("keyboard"),
  ESCAPE("escape"),
  ACCESSIBILITY("accessibility"),
}

/** One drag of the sheet, either by the finger directly or through a scroll container under it. */
private class SheetDrag(var fingerHeight: Float, var sheetOwns: Boolean, val scroll: View?) {
  var lastTranslation = 0f
  var moved = false
}

/** A touch the panel may still turn into a direct drag, in the parent's coordinates. */
private class TouchCandidate(val downX: Float, val downY: Float, val scroll: View?) {
  var dragging = false
  var lastY = downY
  var translation = 0f
}

/**
 * The sheet panel. It fills its container in layout and is translated down so only the current
 * height shows; Android hit-tests the translated bounds, so touches above it reach the content
 * behind. It moves in two ways:
 *
 * - Directly: a vertical drag on content that does not scroll (the handle, a header) is
 *   intercepted after the touch slop and followed with a [VelocityTracker].
 * - Through nested scrolling: a scroll container under the finger (the `RecyclerView` of a NitroUI
 *   `List`) offers its scroll to this [NestedScrollingParent3]. Below the highest detent the sheet
 *   takes every vertical movement and holds the list still; at the highest detent the list
 *   scrolls, and pulling down from the list's top moves the sheet again.
 *
 * Heights are pixels internally; JavaScript hears them in dp.
 */
internal class PersistentSheetLayout(context: Context) : NitroViewGroup(context), NestedScrollingParent3 {
  var detents: List<PersistentSheetDetent> = emptyList()
    set(value) {
      if (field == value) return
      field = value
      resolveHeights()
    }
  var springResponse = 0.3f
  var springDamping = 0.86f
  var reduceMotion = false
    set(value) {
      field = value
      val running = spring
      if (value && running != null) {
        stopSpring()
        setHeight(running.target)
      }
    }
  var dragEnabled = true
    set(value) {
      field = value
      if (!value && drag != null) {
        cancelDrag()
        settle()
      }
    }
  var expandOnKeyboard = true
  var label = ""
    set(value) {
      field = value
      importantForAccessibility =
        if (value.isEmpty()) IMPORTANT_FOR_ACCESSIBILITY_AUTO else IMPORTANT_FOR_ACCESSIBILITY_YES
    }
  var onSnap: ((Int, SheetReason) -> Unit)? = null
  /** Visible height in dp and progress from the lowest to the highest detent. */
  var onPosition: ((Double, Double) -> Unit)? = null

  var heights = FloatArray(0)
    private set
  /** The detent the sheet rests at or is moving to. */
  var index = 0
    private set
  /** The visible height of the panel in pixels. */
  var visibleHeight = 0f
    private set
  val isMoving: Boolean get() = spring != null || drag != null
  /**
   * True while a Reduce Motion jump notifies the observers: the panel and riding controls jump,
   * and followers crossfade their opacity instead, as the Dialog overlay does.
   */
  var crossfading = false
    private set
  val density: Float get() = resources.displayMetrics.density
  private val halfDp: Float get() = 0.5f * density

  private var container = 0f
  private var drag: SheetDrag? = null
  private var spring: SheetSpring? = null
  private var springStart = 0L
  private var frameScheduled = false
  private val choreographer = Choreographer.getInstance()
  private val frame = Choreographer.FrameCallback { time -> stepSpring(time) }
  private val observers = Collections.newSetFromMap(WeakHashMap<SheetObserver, Boolean>())
  private val mainHandler = Handler(Looper.getMainLooper())
  private var positionQueued = false
  private val reportPosition = Runnable {
    positionQueued = false
    onPosition?.invoke((visibleHeight / density).toDouble(), SheetSnap.progress(visibleHeight, heights).toDouble())
  }
  private val keyboard = SheetKeyboard(this)
  private var attached = false
  private var modal = false
  private val hiddenSiblings = WeakHashMap<View, Int>()
  private var escapeHandled = false
  private val nestedHelper = NestedScrollingParentHelper(this)
  private val nestedScratch = IntArray(2)
  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
  private var velocityTracker: VelocityTracker? = null
  private var activePointerId = MotionEvent.INVALID_POINTER_ID
  private var candidate: TouchCandidate? = null

  init {
    // TalkBack announces a container title when focus enters the group (Android 14 and newer).
    ViewCompat.setAccessibilityDelegate(this, object : AccessibilityDelegateCompat() {
      override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfoCompat) {
        super.onInitializeAccessibilityNodeInfo(host, info)
        if (label.isNotEmpty()) info.containerTitle = label
      }
    })
  }

  // Observers

  fun addObserver(observer: SheetObserver) {
    observers.add(observer)
    observer.sheetDidUpdate(this)
    updateModal()
  }

  fun removeObserver(observer: SheetObserver) {
    observers.remove(observer)
    updateModal()
  }

  // Layout

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (h.toFloat() == container) return
    container = h.toFloat()
    resolveHeights()
  }

  private fun resolveHeights() {
    heights = SheetSnap.heights(detents, container, density)
    if (heights.isEmpty()) return
    index = index.coerceIn(0, heights.lastIndex)
    if (drag != null) return
    if (spring != null) animate(heights[index], currentVelocity()) else setHeight(heights[index])
    updateModal()
  }

  // Moving

  /** Moves to a detent without reporting it: the owner already chose it. */
  fun snapTo(target: Int, animated: Boolean) {
    if (drag != null) cancelDrag()
    index = target
    if (heights.isEmpty()) return
    index = target.coerceIn(0, heights.lastIndex)
    if (animated) {
      animate(heights[index], currentVelocity())
    } else {
      stopSpring()
      setHeight(heights[index])
    }
    updateModal()
  }

  /** Moves to a detent the person chose and reports it when it differs from the current one. */
  fun move(target: Int, velocity: Float, reason: SheetReason) {
    if (target !in heights.indices) return
    val changed = target != index
    index = target
    animate(heights[target], velocity)
    updateModal()
    if (changed) onSnap?.invoke(target, reason)
  }

  /** The person can move the sheet: it is enabled and has somewhere to go. */
  val canMove: Boolean get() = dragEnabled && heights.size > 1

  fun step(delta: Int, reason: SheetReason): Boolean {
    if (!canMove) return false
    val target = (index + delta).coerceIn(0, heights.lastIndex)
    if (target == index) return false
    move(target, 0f, reason)
    return true
  }

  /** The handle's tap: up one detent, and from the highest back to the lowest. */
  fun cycle(reason: SheetReason): Boolean {
    if (!canMove) return false
    move(if (index == heights.lastIndex) 0 else index + 1, 0f, reason)
    return true
  }

  /** The scrim's tap: down to the second-highest detent. */
  fun lowerFromTop(reason: SheetReason) {
    if (canMove) move(heights.size - 2, 0f, reason)
  }

  fun expandForKeyboard() {
    if (expandOnKeyboard && canMove && index != heights.lastIndex) move(heights.lastIndex, 0f, SheetReason.KEYBOARD)
  }

  /** The keyboard's escape lowers the sheet to its lowest detent. */
  fun performEscape(): Boolean {
    if (!canMove || index <= 0) return false
    move(0, 0f, SheetReason.ESCAPE)
    return true
  }

  private fun settle() {
    if (heights.isNotEmpty()) animate(heights[index], 0f)
  }

  private fun currentVelocity(): Float {
    val running = spring ?: return 0f
    return running.state((System.nanoTime() - springStart) / 1e9f).velocity
  }

  private fun animate(goal: Float, velocity: Float) {
    val arrived = abs(goal - visibleHeight) < halfDp && abs(velocity) < 8 * density
    if (reduceMotion || !isAttachedToWindow || arrived) {
      stopSpring()
      crossfading = reduceMotion && isAttachedToWindow && abs(goal - visibleHeight) >= halfDp
      try {
        setHeight(goal)
      } finally {
        crossfading = false
      }
      return
    }
    spring = SheetSpring(visibleHeight, goal, velocity, springResponse, springDamping)
    springStart = System.nanoTime()
    if (!frameScheduled) {
      frameScheduled = true
      choreographer.postFrameCallback(frame)
    }
  }

  private fun stepSpring(frameTimeNanos: Long) {
    frameScheduled = false
    val running = spring ?: return
    val state = running.state(max(0L, frameTimeNanos - springStart) / 1e9f)
    if (running.isSettled(state, density)) {
      stopSpring()
      setHeight(running.target)
      return
    }
    setHeight(state.position)
    frameScheduled = true
    choreographer.postFrameCallback(frame)
  }

  private fun stopSpring() {
    spring = null
    if (frameScheduled) choreographer.removeFrameCallback(frame)
    frameScheduled = false
  }

  private fun setHeight(next: Float) {
    visibleHeight = next
    // The panel's bottom never lifts off the container, even while a spring overshoots.
    translationY = max(0f, height - next)
    for (observer in observers) observer.sheetDidUpdate(this)
    queuePosition()
  }

  /** JavaScript hears the position at most once per frame, and only when it asked. */
  private fun queuePosition() {
    if (onPosition == null || positionQueued) return
    positionQueued = true
    mainHandler.post(reportPosition)
  }

  // Drag, shared by touches, nested scrolling and the test probe

  /** Starts following a finger, catching a running spring where it is. */
  fun beginDrag(scroll: View?) {
    stopSpring()
    val top = heights.lastOrNull() ?: visibleHeight
    drag = SheetDrag(visibleHeight, scroll == null || visibleHeight < top - halfDp, scroll)
  }

  /** `translation` is the finger's total vertical travel in pixels; positive is down. */
  fun moveDrag(translation: Float) {
    val current = drag ?: return
    val delta = translation - current.lastTranslation
    current.lastTranslation = translation
    dragBy(delta)
  }

  /**
   * Applies `delta` pixels of finger travel (positive down) and returns the part the sheet took;
   * the rest belongs to the scroll container under the finger, if any.
   */
  fun dragBy(delta: Float): Float {
    val current = drag ?: return 0f
    if (heights.isEmpty()) return 0f
    val lowest = heights.first()
    val top = heights.last()
    val scroll = current.scroll
    if (scroll != null) {
      val below = current.fingerHeight < top - halfDp
      val atTop = !scroll.canScrollVertically(-1)
      if (delta < 0) current.sheetOwns = below else if (delta > 0) current.sheetOwns = below || atTop
    }
    if (!current.sheetOwns || delta == 0f) return 0f
    // With a list under the finger, travel past the top detent scrolls the list instead.
    val used = if (scroll != null && delta < 0) max(delta, current.fingerHeight - top) else delta
    current.fingerHeight -= used
    current.moved = true
    setHeight(SheetSnap.resist(current.fingerHeight, lowest, top, min(container * 0.1f, 80 * density)))
    return used
  }

  /** `velocity` is in pixels per second; positive grows the sheet. */
  fun endDrag(velocity: Float) {
    val finished = drag ?: return
    drag = null
    if (!finished.moved || heights.isEmpty()) {
      // A touch that caught a moving sheet without dragging lets it finish its way.
      settle()
      return
    }
    val fling = if (finished.sheetOwns) velocity else 0f
    move(SheetSnap.target(visibleHeight, fling, heights, density), fling, SheetReason.DRAG)
  }

  private fun cancelDrag() {
    drag = null
    candidate = null
  }

  // Direct touches

  private val canDrag: Boolean get() = dragEnabled && heights.isNotEmpty() && drag == null

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    trackPointer(event)
    return super.dispatchTouchEvent(event)
  }

  /** Feeds the velocity tracker in the parent's space (the panel moves under the finger). */
  private fun trackPointer(event: MotionEvent) {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        velocityTracker?.clear()
        activePointerId = event.getPointerId(0)
      }
      MotionEvent.ACTION_POINTER_UP -> if (event.getPointerId(event.actionIndex) == activePointerId) {
        val next = if (event.actionIndex == 0) 1 else 0
        activePointerId = event.getPointerId(next)
        candidate?.lastY = event.getY(next) + translationY
      }
    }
    val tracker = velocityTracker ?: VelocityTracker.obtain().also { velocityTracker = it }
    val copy = MotionEvent.obtain(event)
    copy.offsetLocation(translationX, translationY)
    tracker.addMovement(copy)
    copy.recycle()
  }

  /** The finger's vertical velocity at release, in pixels per second; positive grows the sheet. */
  private fun releaseVelocity(): Float {
    val tracker = velocityTracker ?: return 0f
    tracker.computeCurrentVelocity(1000)
    return -tracker.getYVelocity(activePointerId)
  }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        candidate = null
        if (!canDrag) return false
        val next = TouchCandidate(event.x, event.y + translationY, verticalScrollAt(this, event.x, event.y))
        candidate = next
        // A touch catches the moving sheet where it is, and the finger takes over from there.
        if (spring != null) startDirectDrag(next)
        return next.dragging
      }
      MotionEvent.ACTION_MOVE -> return considerDrag(event)
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> candidate = null
    }
    return false
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_MOVE -> {
        val current = candidate ?: return true
        if (!current.dragging && !considerDrag(event)) return true
        val pointer = event.findPointerIndex(activePointerId)
        if (pointer < 0) return true
        val y = event.getY(pointer) + translationY
        current.translation += y - current.lastY
        current.lastY = y
        moveDrag(current.translation)
      }
      MotionEvent.ACTION_UP -> {
        if (candidate?.dragging == true) endDrag(releaseVelocity())
        candidate = null
      }
      MotionEvent.ACTION_CANCEL -> {
        if (candidate?.dragging == true) endDrag(0f)
        candidate = null
      }
    }
    // The panel takes every touch inside it, so nothing behind it reacts.
    return true
  }

  /** Starts a direct drag once the finger passes the touch slop vertically. */
  private fun considerDrag(event: MotionEvent): Boolean {
    val current = candidate ?: return false
    if (current.dragging) return true
    val pointer = event.findPointerIndex(activePointerId)
    if (pointer < 0) return false
    val dx = event.getX(pointer) - current.downX
    val dy = event.getY(pointer) + translationY - current.downY
    if (abs(dy) > touchSlop && abs(dy) > abs(dx)) {
      if (!takesDirectDrag(current.scroll, dy)) {
        candidate = null
        return false
      }
      current.lastY = event.getY(pointer) + translationY
      startDirectDrag(current)
      return true
    }
    // A horizontal movement belongs to the content.
    if (abs(dx) > touchSlop) candidate = null
    return false
  }

  /**
   * A scroll container with nested scrolling hands its drag over in [onNestedPreScroll]. One
   * without it (a plain `ScrollView`) only gives the sheet a drag that the iOS rules would: any
   * drag below the highest detent, and a pull down from the content's top.
   */
  private fun takesDirectDrag(scroll: View?, dy: Float): Boolean {
    if (scroll == null) return true
    if (scroll.isNestedScrollingEnabled) return false
    val below = visibleHeight < heights.last() - halfDp
    return below || (dy > 0 && !scroll.canScrollVertically(-1))
  }

  private fun startDirectDrag(touch: TouchCandidate) {
    touch.dragging = true
    beginDrag(null)
    parent?.requestDisallowInterceptTouchEvent(true)
  }

  // Nested scrolling

  override fun onStartNestedScroll(child: View, target: View, axes: Int, type: Int): Boolean =
    type == ViewCompat.TYPE_TOUCH && axes and ViewCompat.SCROLL_AXIS_VERTICAL != 0 && canDrag &&
      target.scrollsVertically()

  override fun onNestedScrollAccepted(child: View, target: View, axes: Int, type: Int) {
    nestedHelper.onNestedScrollAccepted(child, target, axes, type)
    beginDrag(target)
  }

  override fun onStopNestedScroll(target: View, type: Int) {
    nestedHelper.onStopNestedScroll(target, type)
    if (type == ViewCompat.TYPE_TOUCH && drag?.scroll === target) endDrag(releaseVelocity())
  }

  override fun onNestedPreScroll(target: View, dx: Int, dy: Int, consumed: IntArray, type: Int) {
    if (type != ViewCompat.TYPE_TOUCH || drag?.scroll !== target || dy == 0) return
    consumed[1] = consumedPixels(dy, dragBy(-dy.toFloat()))
  }

  override fun onNestedScroll(
    target: View,
    dxConsumed: Int,
    dyConsumed: Int,
    dxUnconsumed: Int,
    dyUnconsumed: Int,
    type: Int,
    consumed: IntArray,
  ) {
    // A list that reached its top mid-movement passes the rest of a downward pull to the sheet.
    if (type != ViewCompat.TYPE_TOUCH || drag?.scroll !== target || dyUnconsumed >= 0) return
    consumed[1] += consumedPixels(dyUnconsumed, dragBy(-dyUnconsumed.toFloat()))
  }

  override fun onNestedScroll(target: View, dxConsumed: Int, dyConsumed: Int, dxUnconsumed: Int, dyUnconsumed: Int, type: Int) {
    nestedScratch.fill(0)
    onNestedScroll(target, dxConsumed, dyConsumed, dxUnconsumed, dyUnconsumed, type, nestedScratch)
  }

  /** The scroll pixels (positive up) matching the finger travel the sheet took (positive down). */
  private fun consumedPixels(dy: Int, used: Float): Int = if (used == -dy.toFloat()) dy else (-used).roundToInt()

  /** While the sheet owns the gesture it settles itself when the finger lifts; the list must not fling. */
  override fun onNestedPreFling(target: View, velocityX: Float, velocityY: Float): Boolean {
    val current = drag ?: return false
    if (current.scroll !== target || heights.isEmpty()) return false
    return current.sheetOwns && (current.moved || visibleHeight < heights.last() - halfDp)
  }

  override fun onNestedFling(target: View, velocityX: Float, velocityY: Float, consumed: Boolean) = false

  override fun getNestedScrollAxes(): Int = nestedHelper.nestedScrollAxes

  // A platform ScrollView with nested scrolling enabled calls the untyped forms.
  override fun onStartNestedScroll(child: View, target: View, axes: Int): Boolean =
    onStartNestedScroll(child, target, axes, ViewCompat.TYPE_TOUCH)

  override fun onNestedScrollAccepted(child: View, target: View, axes: Int) =
    onNestedScrollAccepted(child, target, axes, ViewCompat.TYPE_TOUCH)

  override fun onStopNestedScroll(target: View) = onStopNestedScroll(target, ViewCompat.TYPE_TOUCH)

  override fun onNestedPreScroll(target: View, dx: Int, dy: Int, consumed: IntArray) =
    onNestedPreScroll(target, dx, dy, consumed, ViewCompat.TYPE_TOUCH)

  override fun onNestedScroll(target: View, dxConsumed: Int, dyConsumed: Int, dxUnconsumed: Int, dyUnconsumed: Int) =
    onNestedScroll(target, dxConsumed, dyConsumed, dxUnconsumed, dyUnconsumed, ViewCompat.TYPE_TOUCH)

  // Keyboard escape

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (super.dispatchKeyEvent(event)) return true
    if (event.keyCode != KeyEvent.KEYCODE_ESCAPE) return false
    // Both halves of a handled escape are consumed, so the system's fallback to back never fires.
    if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) escapeHandled = performEscape()
    val handled = escapeHandled
    if (event.action == KeyEvent.ACTION_UP) escapeHandled = false
    return handled
  }

  // Window and accessibility

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    attached = true
    keyboard.attach()
    updateModal()
  }

  override fun onDetachedFromWindow() {
    attached = false
    spring?.let {
      stopSpring()
      setHeight(it.target)
    }
    cancelDrag()
    keyboard.detach()
    updateModal()
    velocityTracker?.recycle()
    velocityTracker = null
    super.onDetachedFromWindow()
  }

  /**
   * With a scrim at the highest detent, the content behind is out of reach, also for TalkBack: the
   * panel's siblings (other than its followers) hide their subtrees, the Android counterpart of
   * `accessibilityViewIsModal`. Their own settings come back when the sheet lowers or leaves.
   */
  private fun updateModal() {
    val dimmed = attached && heights.size > 1 && index == heights.lastIndex && observers.any { it.dimsContent }
    if (dimmed == modal) return
    modal = dimmed
    if (!dimmed) {
      for ((view, previous) in hiddenSiblings) view.importantForAccessibility = previous
      hiddenSiblings.clear()
      return
    }
    val group = parent as? ViewGroup ?: return
    for (position in 0 until group.childCount) {
      val sibling = group.getChildAt(position)
      if (sibling === this || sibling is SheetObserver) continue
      hiddenSiblings[sibling] = sibling.importantForAccessibility
      sibling.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    }
  }
}
