package com.margelo.nitro.uikit

import android.content.Context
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

/**
 * Reports whether a sibling scroll view's content extends under this bar. The dock watches scrolls
 * on its own view tree observer and removes only that listener. The callback fires only when the
 * occluded boolean changes, and the dock never writes the scroll view's padding.
 */
private class DockBarGroup(context: Context) : NitroViewGroup(context) {
  var onChange: ((Boolean) -> Unit)? = null
    set(value) {
      field = value
      report(force = true)
    }

  private var scroll: View? = null
  private var last: Boolean? = null
  private val point = FloatArray(2)
  private var scrollObserver: ViewTreeObserver? = null
  private val scrollListener = ViewTreeObserver.OnScrollChangedListener { report(force = false) }
  private val layoutListener = View.OnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> report(force = false) }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (scrollObserver == null) {
      val observer = viewTreeObserver
      observer.addOnScrollChangedListener(scrollListener)
      scrollObserver = observer
    }
    post { if (isAttachedToWindow) bind() }
  }

  override fun onDetachedFromWindow() {
    val observer = scrollObserver
    if (observer != null && observer.isAlive) {
      observer.removeOnScrollChangedListener(scrollListener)
    }
    scrollObserver = null
    unbind()
    super.onDetachedFromWindow()
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    bind()
  }

  private fun bind() {
    val parent = parent as? ViewGroup ?: return
    val next = findScroll(parent)
    if (next === scroll) {
      report(force = false)
      return
    }
    clearScroll()
    scroll = next
    next?.addOnLayoutChangeListener(layoutListener)
    last = null
    report(force = false)
  }

  private fun unbind() {
    clearScroll()
    last = null
  }

  private fun clearScroll() {
    scroll?.removeOnLayoutChangeListener(layoutListener)
    scroll = null
  }

  /** The first sibling that scrolls, or the first scrolling descendant of a sibling. */
  private fun findScroll(parent: ViewGroup): View? {
    for (index in 0 until parent.childCount) {
      val child = parent.getChildAt(index) ?: continue
      if (child === this) continue
      if (child is ScrollingView || child is ScrollView) return child
      if (child is ViewGroup) {
        val nested = firstScrolling(child)
        if (nested != null) return nested
      }
    }
    return null
  }

  private fun firstScrolling(root: ViewGroup): View? {
    for (index in 0 until root.childCount) {
      val child = root.getChildAt(index) ?: continue
      if (child is ScrollingView || child is ScrollView) return child
      if (child is ViewGroup) {
        val nested = firstScrolling(child)
        if (nested != null) return nested
      }
    }
    return null
  }

  private data class ScrollExtent(val range: Int, val offset: Int)

  /** `ScrollingView` first: a framework `ScrollView` does not implement that interface. */
  private fun verticalExtent(host: View): ScrollExtent? {
    if (host is ScrollingView) {
      return ScrollExtent(host.computeVerticalScrollRange(), host.computeVerticalScrollOffset())
    }
    if (host is ScrollView) {
      val child = host.getChildAt(0)
      return ScrollExtent(
        frameworkScrollRange(child?.height ?: 0, host.paddingTop, host.paddingBottom),
        host.scrollY,
      )
    }
    return null
  }

  /** Map a viewport-local point into the shared ancestor, including transforms and parent scroll. */
  private fun yInAncestor(view: View, y: Float, ancestor: View): Float? {
    point[0] = 0f
    point[1] = y
    var current = view
    while (current !== ancestor) {
      val parent = current.parent as? View ?: return null
      val matrix = current.matrix
      if (!matrix.isIdentity) matrix.mapPoints(point)
      point[0] += (current.left - parent.scrollX).toFloat()
      point[1] += (current.top - parent.scrollY).toFloat()
      current = parent
    }
    return point[1]
  }

  /** One density-independent pixel of slop, matching `contentOccludes`. */
  private fun report(force: Boolean) {
    val host = scroll ?: return
    val extent = verticalExtent(host) ?: return
    val ancestor = parent as? View ?: return
    val contentBottom = yInAncestor(host, (extent.range - extent.offset).toFloat(), ancestor) ?: return
    val barTop = yInAncestor(this, 0f, ancestor) ?: return
    val occluded = dockOccluded(contentBottom, barTop, resources.displayMetrics.density)
    if (!force && last == occluded) return
    last = occluded
    onChange?.invoke(occluded)
  }
}

class HybridNativeDockBar private constructor(
  private val view: DockBarGroup,
  override val nativeState: ViewState,
) : HybridNativeDockBarSpec(), NativeView, ViewOperations by nativeState {
  override var onOccludedChange: Callback<(Boolean) -> Unit>? = null
    set(value) {
      field = value
      view.onChange = value?.let { callback ->
        { occluded: Boolean -> callback.callOnUI(occluded) }
      }
    }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativeDockBarSpec.Companion {
    override fun constructor(): HybridNativeDockBar {
      val view = DockBarGroup(AndroidHost.context)
      return HybridNativeDockBar(view, ViewState(view))
    }
  }
}
