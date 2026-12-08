package com.margelo.nitro.uikit

import android.content.Context
import android.view.Choreographer
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.widget.ScrollView
import androidx.core.view.ScrollingView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.min

/**
 * Finds the first scrolling view below it (the `RecyclerView` of a NitroUI `List`), scrolls it on
 * every frame while `velocity` is not zero and reports scroll changes once per frame.
 *
 * It also carries a drag that a [DragSourceGroup] inside it started: from the next event on, the
 * bridge cancels the content and the list under the finger and hands every event to that source,
 * so the drag survives the list recycling the source's cell during auto-scroll.
 */
internal class ScrollBridgeGroup(context: Context) : NitroViewGroup(context) {
  var onScroll: (() -> Unit)? = null
  var velocity = 0.0
    set(value) {
      field = value
      updateFrames()
    }

  private var lastFrame = 0L
  private var remainder = 0.0
  private var scheduled = false
  private var reportPending = false
  private val choreographer = Choreographer.getInstance()
  private val scrollListener = ViewTreeObserver.OnScrollChangedListener { report() }
  private val frame = object : Choreographer.FrameCallback {
    override fun doFrame(frameTimeNanos: Long) {
      scheduled = false
      if (velocity == 0.0 || !isAttachedToWindow) {
        lastFrame = 0L
        return
      }
      val previous = if (lastFrame == 0L) frameTimeNanos else lastFrame
      lastFrame = frameTimeNanos
      // A long frame must not throw the content far: cap the step at two 60 Hz frames.
      val seconds = min((frameTimeNanos - previous) / 1e9, 1.0 / 30.0)
      val pixels = velocity * resources.displayMetrics.density * seconds + remainder
      val step = pixels.toInt()
      remainder = pixels - step
      val target = scrollingChild()
      if (target != null && step != 0 && target.canScrollVertically(if (step > 0) 1 else -1)) {
        target.scrollBy(0, step)
      }
      schedule()
    }
  }

  private var carried: DragSourceGroup? = null
  private var childrenCancelled = false
  /** After a carried drag ends early (a cancel), the rest of that touch stays with the bridge. */
  private var swallowUntilUp = false

  fun carry(source: DragSourceGroup) {
    carried = source
    childrenCancelled = false
    swallowUntilUp = false
  }

  fun release(source: DragSourceGroup) {
    if (carried !== source) return
    carried = null
    swallowUntilUp = true
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    val source = carried
    if (source == null && event.actionMasked == MotionEvent.ACTION_DOWN) swallowUntilUp = false
    if (source == null && !swallowUntilUp) return super.dispatchTouchEvent(event)
    if (!childrenCancelled) {
      // The list and the pressed content let go once; later events never reach them.
      childrenCancelled = true
      val cancel = MotionEvent.obtain(event)
      cancel.action = MotionEvent.ACTION_CANCEL
      super.dispatchTouchEvent(cancel)
      cancel.recycle()
    }
    source?.carried(event)
    val action = event.actionMasked
    if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) swallowUntilUp = false
    return true
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnScrollChangedListener(scrollListener)
    updateFrames()
  }

  override fun onDetachedFromWindow() {
    // The list left the screen with a drag in it: that drag ends as cancelled.
    carried?.cancel()
    carried = null
    swallowUntilUp = false
    viewTreeObserver.removeOnScrollChangedListener(scrollListener)
    choreographer.removeFrameCallback(frame)
    scheduled = false
    lastFrame = 0L
    super.onDetachedFromWindow()
  }

  private fun report() {
    if (onScroll == null || reportPending) return
    reportPending = true
    post {
      reportPending = false
      onScroll?.invoke()
    }
  }

  private fun updateFrames() {
    if (velocity == 0.0) {
      choreographer.removeFrameCallback(frame)
      scheduled = false
      lastFrame = 0L
      remainder = 0.0
      return
    }
    schedule()
  }

  private fun schedule() {
    if (scheduled || !isAttachedToWindow) return
    scheduled = true
    choreographer.postFrameCallback(frame)
  }

  private fun scrollingChild(): View? {
    val queue = ArrayDeque<View>()
    for (index in 0 until childCount) queue.add(getChildAt(index))
    while (queue.isNotEmpty()) {
      val view = queue.removeFirst()
      if (view is ScrollingView || view is ScrollView) return view
      if (view is ViewGroup) for (index in 0 until view.childCount) queue.add(view.getChildAt(index))
    }
    return null
  }
}

class HybridNativeScrollBridge private constructor(
  private val view: ScrollBridgeGroup,
  override val nativeState: ViewState,
) : HybridNativeScrollBridgeSpec(), NativeView, ViewOperations by nativeState {
  override var autoScrollVelocity: Double = 0.0
    set(value) {
      field = value
      view.velocity = if (value.isFinite()) value else 0.0
    }
  override var onScroll: Callback<() -> Unit>? = null
    set(value) {
      field = value
      view.onScroll = value?.let { callback -> { callback.callOnUI() } }
    }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativeScrollBridgeSpec.Companion {
    override fun constructor(): HybridNativeScrollBridge {
      val view = ScrollBridgeGroup(AndroidHost.context)
      return HybridNativeScrollBridge(view, ViewState(view))
    }
  }
}
