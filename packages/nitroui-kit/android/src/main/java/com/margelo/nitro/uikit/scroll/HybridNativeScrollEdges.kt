package com.margelo.nitro.uikit

import android.annotation.SuppressLint
import android.content.Context
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.inputmethod.InputMethodManager
import androidx.recyclerview.widget.RecyclerView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * Finds the `RecyclerView` of the NitroUI `List` below it and reports when the scroll position
 * enters or leaves the zone near either end. Scroll and layout changes are read on the UI thread;
 * JavaScript only hears about crossings, and about content growth while the position stays near
 * the end. It can also flip the list vertically and hide the keyboard when a drag starts.
 */
internal class ScrollEdgesGroup(context: Context) : NitroViewGroup(context) {
  var startThreshold = 48.0
  var endThreshold = 240.0
  var inverted = false
    set(value) {
      field = value
      applyInversion()
    }
  var keyboardDismiss = ScrollKeyboardDismiss.NONE
  var onEdgesChange: ((Boolean, Boolean) -> Unit)? = null
    set(value) {
      field = value
      reported = null
      evaluate(force = true)
    }

  private var reported: Pair<Boolean, Boolean>? = null
  private var reportedRange = 0
  private var pending = false
  private var recycler: RecyclerView? = null
  private val scrollListener = ViewTreeObserver.OnScrollChangedListener { evaluate(force = false) }
  private val layoutListener = ViewTreeObserver.OnGlobalLayoutListener { evaluate(force = false) }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnScrollChangedListener(scrollListener)
    viewTreeObserver.addOnGlobalLayoutListener(layoutListener)
    attach()
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnScrollChangedListener(scrollListener)
    viewTreeObserver.removeOnGlobalLayoutListener(layoutListener)
    super.onDetachedFromWindow()
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    attach()
  }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    // A drag that starts on the list puts the keyboard away. Android has no interactive dismissal,
    // so both modes hide it once the finger starts moving.
    if (keyboardDismiss != ScrollKeyboardDismiss.NONE && event.actionMasked == MotionEvent.ACTION_MOVE) {
      val focused = rootView.findFocus()
      if (focused != null && recycler?.scrollState == RecyclerView.SCROLL_STATE_DRAGGING) {
        val input = context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
        input?.hideSoftInputFromWindow(focused.windowToken, 0)
      }
    }
    return super.onInterceptTouchEvent(event)
  }

  fun scrollToStart(animated: Boolean) {
    val list = attach() ?: return
    if (animated) list.smoothScrollToPosition(0) else list.scrollToPosition(0)
  }

  private fun attach(): RecyclerView? {
    val current = recycler
    if (current != null && isDescendant(current)) return current
    val found = firstRecycler(this)
    recycler = found
    applyInversion()
    evaluate(force = true)
    return found
  }

  private fun isDescendant(view: View): Boolean {
    var parent = view.parent
    while (parent != null) {
      if (parent === this) return true
      parent = parent.parent
    }
    return false
  }

  private fun firstRecycler(root: ViewGroup): RecyclerView? {
    val queue = ArrayDeque<View>()
    for (index in 0 until root.childCount) queue.add(root.getChildAt(index))
    while (queue.isNotEmpty()) {
      val view = queue.removeFirst()
      if (view is RecyclerView) return view
      if (view is ViewGroup) for (index in 0 until view.childCount) queue.add(view.getChildAt(index))
    }
    return null
  }

  private fun applyInversion() {
    val list = recycler ?: return
    val scale = if (inverted) -1f else 1f
    if (list.scaleY != scale) list.scaleY = scale
  }

  @SuppressLint("NewApi")
  private fun evaluate(force: Boolean) {
    val list = recycler ?: return
    if (onEdgesChange == null) return
    val density = resources.displayMetrics.density
    val offset = list.computeVerticalScrollOffset()
    val range = list.computeVerticalScrollRange()
    val extent = list.computeVerticalScrollExtent()
    val fromStart = offset / density
    val fromEnd = (range - extent - offset) / density
    val next = Pair(fromStart <= startThreshold, fromEnd <= endThreshold)
    val grew = next.second && range > reportedRange
    if (!force && reported == next && !grew) return
    reported = next
    reportedRange = range
    if (pending) return
    pending = true
    post {
      pending = false
      val state = reported ?: return@post
      onEdgesChange?.invoke(state.first, state.second)
    }
  }
}

class HybridNativeScrollEdges private constructor(
  private val view: ScrollEdgesGroup,
  override val nativeState: ViewState,
) : HybridNativeScrollEdgesSpec(), NativeView, ViewOperations by nativeState {
  override var startThreshold: Double = 48.0
    set(value) {
      field = value
      view.startThreshold = if (value.isFinite()) maxOf(value, 0.0) else 0.0
    }
  override var endThreshold: Double = 240.0
    set(value) {
      field = value
      view.endThreshold = if (value.isFinite()) maxOf(value, 0.0) else 0.0
    }
  override var inverted: Boolean = false
    set(value) {
      field = value
      view.inverted = value
    }
  override var keyboardDismiss: ScrollKeyboardDismiss = ScrollKeyboardDismiss.NONE
    set(value) {
      field = value
      view.keyboardDismiss = value
    }
  override var onEdgesChange: Callback<(nearStart: Boolean, nearEnd: Boolean) -> Unit>? = null
    set(value) {
      field = value
      view.onEdgesChange = value?.let { callback -> { start, end -> callback.callOnUI(start, end) } }
    }

  override fun scrollToStart(animated: Boolean) {
    view.post { view.scrollToStart(animated) }
  }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativeScrollEdgesSpec.Companion {
    override fun constructor(): HybridNativeScrollEdges {
      val view = ScrollEdgesGroup(AndroidHost.context)
      return HybridNativeScrollEdges(view, ViewState(view))
    }
  }
}
