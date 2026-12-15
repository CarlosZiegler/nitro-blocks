package com.margelo.nitro.uikit

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.content.Context
import android.os.SystemClock
import android.provider.Settings
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.hypot

/**
 * Owns the touch of a draggable handle, row or tile. With no press duration the drag starts on
 * touch down; otherwise it starts once the finger rests without moving past the touch slop.
 *
 * A started drag belongs to the session, not to the cell: when a [ScrollBridgeGroup] encloses the
 * source, the bridge takes the rest of the gesture, cancels the content under the finger and
 * forwards every later event here, so a recycled or detached cell keeps its drag. Without a
 * bridge the group steals the gesture itself.
 */
internal class DragSourceGroup(context: Context) : NitroViewGroup(context) {
  var pressDuration = -1.0
  var onDrag: ((DragPhase, Double, Double) -> Unit)? = null
  var jiggle = false
    set(value) {
      field = value
      updateJiggle()
    }

  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private var dragging = false
  /** The enclosing bridge that carries this drag; set while it does. */
  private var carrier: ScrollBridgeGroup? = null
  private var ignoreUntilUp = false
  private var downX = 0f
  private var downY = 0f
  private var lastRawX = 0f
  private var lastRawY = 0f
  private var jiggleAnimator: ObjectAnimator? = null
  private val origin = IntArray(2)
  private val startDrag = Runnable { begin(fromTimer = true) }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    if (carrier != null) return false
    track(event)
    return when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        ignoreUntilUp = false
        downX = event.rawX
        downY = event.rawY
        if (pressDuration < 0) return false
        if (pressDuration == 0.0) {
          begin(fromTimer = false)
          true
        } else {
          postDelayed(startDrag, (pressDuration * 1000).toLong())
          false
        }
      }
      MotionEvent.ACTION_MOVE -> {
        if (!dragging && hypot(event.rawX - downX, event.rawY - downY) > slop) removeCallbacks(startDrag)
        dragging
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        removeCallbacks(startDrag)
        if (dragging) finish(if (event.actionMasked == MotionEvent.ACTION_UP) DragPhase.ENDED else DragPhase.CANCELLED)
        false
      }
      else -> dragging
    }
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (carrier != null) return true
    track(event)
    when (event.actionMasked) {
      // No child took the touch: keep receiving it so a resting finger can still start a drag.
      MotionEvent.ACTION_DOWN -> return pressDuration >= 0
      MotionEvent.ACTION_MOVE -> {
        if (dragging) emit(DragPhase.MOVED)
        else if (hypot(event.rawX - downX, event.rawY - downY) > slop) removeCallbacks(startDrag)
      }
      MotionEvent.ACTION_UP -> {
        removeCallbacks(startDrag)
        if (dragging) finish(DragPhase.ENDED)
      }
      MotionEvent.ACTION_CANCEL -> {
        removeCallbacks(startDrag)
        if (dragging) finish(DragPhase.CANCELLED)
      }
    }
    return true
  }

  /** A descendant source took the gesture (a handle inside a row): this source's rest timer stops. */
  override fun requestDisallowInterceptTouchEvent(disallowIntercept: Boolean) {
    if (disallowIntercept && !dragging) removeCallbacks(startDrag)
    super.requestDisallowInterceptTouchEvent(disallowIntercept)
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(startDrag)
    // A carried drag outlives its recycled cell; only a drag this group tracks itself ends here.
    if (dragging && carrier == null) finish(DragPhase.CANCELLED)
    jiggleAnimator?.cancel()
    jiggleAnimator = null
    super.onDetachedFromWindow()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    updateJiggle()
  }

  fun cancel() {
    if (!dragging) return
    ignoreUntilUp = true
    finish(DragPhase.CANCELLED)
  }

  /** An event of the carried drag, delivered by the bridge whatever happened to this cell. */
  fun carried(event: MotionEvent) {
    track(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_MOVE -> emit(DragPhase.MOVED)
      MotionEvent.ACTION_UP -> finish(DragPhase.ENDED)
      MotionEvent.ACTION_CANCEL -> finish(DragPhase.CANCELLED)
    }
  }

  private fun track(event: MotionEvent) {
    lastRawX = event.rawX
    lastRawY = event.rawY
  }

  private fun begin(fromTimer: Boolean) {
    if (dragging || ignoreUntilUp || !isAttachedToWindow) return
    dragging = true
    // Stops the list from scrolling and the rest timer of any source around this one.
    parent?.requestDisallowInterceptTouchEvent(true)
    val bridge = enclosingBridge()
    if (bridge != null) {
      carrier = bridge
      bridge.carry(this)
    } else if (fromTimer) {
      cancelChildren()
    }
    emit(DragPhase.BEGAN)
  }

  private fun finish(phase: DragPhase) {
    if (!dragging) return
    dragging = false
    carrier?.release(this)
    emit(phase)
    carrier = null
  }

  /** The content under the finger lost the press to the drag: lifting the finger must not click it. */
  private fun cancelChildren() {
    val now = SystemClock.uptimeMillis()
    val cancel = MotionEvent.obtain(now, now, MotionEvent.ACTION_CANCEL, 0f, 0f, 0)
    for (index in 0 until childCount) getChildAt(index).dispatchTouchEvent(cancel)
    cancel.recycle()
  }

  private fun enclosingBridge(): ScrollBridgeGroup? {
    var ancestor = parent
    while (ancestor is View) {
      if (ancestor is ScrollBridgeGroup) return ancestor
      ancestor = ancestor.parent
    }
    return null
  }

  /** Window points, measured like the renderer's `getFrameInWindow`: from the root view's origin. */
  private fun emit(phase: DragPhase) {
    if (ignoreUntilUp && phase != DragPhase.CANCELLED) return
    // A recycled cell may be detached; the bridge still sits in the window.
    (carrier ?: this).rootView.getLocationOnScreen(origin)
    val density = resources.displayMetrics.density.toDouble()
    onDrag?.invoke(phase, (lastRawX - origin[0]) / density, (lastRawY - origin[1]) / density)
  }

  private fun animationsRemoved(): Boolean =
    Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f

  private fun updateJiggle() {
    val active = jiggle && isAttachedToWindow && !animationsRemoved()
    if (!active) {
      jiggleAnimator?.cancel()
      jiggleAnimator = null
      rotation = 0f
      return
    }
    if (jiggleAnimator != null) return
    jiggleAnimator = ObjectAnimator.ofFloat(this, "rotation", -1.4f, 1.4f).apply {
      duration = 130
      repeatCount = ValueAnimator.INFINITE
      repeatMode = ValueAnimator.REVERSE
      // Neighbouring tiles start at different points of the cycle.
      currentPlayTime = (Math.random() * 130).toLong()
      start()
    }
  }
}

class HybridNativeDragSource private constructor(
  private val view: DragSourceGroup,
  override val nativeState: ViewState,
) : HybridNativeDragSourceSpec(), NativeView, ViewOperations by nativeState {
  override var pressDuration: Double = -1.0
    set(value) {
      field = value
      view.pressDuration = if (value.isFinite()) value else -1.0
    }
  override var jiggle: Boolean = false
    set(value) {
      field = value
      view.jiggle = value
    }
  override var onDrag: Callback<(phase: DragPhase, x: Double, y: Double) -> Unit>? = null
    set(value) {
      field = value
      // Touch events already run on the JavaScript looper; report a throwing handler, keep the drag.
      view.onDrag = value?.let { callback -> { phase, x, y -> runCatching { callback.callSync(phase, x, y) } } }
    }

  init {
    nativeState.bind(this)
  }

  override fun cancelDrag() {
    view.cancel()
  }

  companion object : HybridNativeDragSourceSpec.Companion {
    override fun constructor(): HybridNativeDragSource {
      val view = DragSourceGroup(AndroidHost.context)
      return HybridNativeDragSource(view, ViewState(view))
    }
  }
}
