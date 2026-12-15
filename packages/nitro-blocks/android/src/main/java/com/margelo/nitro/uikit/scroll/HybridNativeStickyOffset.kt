package com.margelo.nitro.uikit

import android.content.Context
import android.view.View
import android.view.ViewTreeObserver
import android.widget.HorizontalScrollView
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * Keeps its content at the leading edge of the nearest `HorizontalScrollView` around it with a
 * translation that follows the scroll position on the UI thread, like a table's first column.
 */
internal class StickyOffsetGroup(context: Context) : NitroViewGroup(context) {
  var pinned = true
    set(value) {
      field = value
      update()
    }

  private var scroll: HorizontalScrollView? = null
  private val scrollListener = ViewTreeObserver.OnScrollChangedListener { update() }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnScrollChangedListener(scrollListener)
    scroll = findScroll()
    update()
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnScrollChangedListener(scrollListener)
    scroll = null
    super.onDetachedFromWindow()
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    if (scroll == null) scroll = findScroll()
    update()
  }

  private fun findScroll(): HorizontalScrollView? {
    var parent = parent
    while (parent != null) {
      if (parent is HorizontalScrollView) return parent
      parent = parent.parent
    }
    return null
  }

  private fun update() {
    val container = scroll
    if (!pinned || container == null) {
      if (translationX != 0f) translationX = 0f
      return
    }
    val content = container.getChildAt(0)
    val maximum = maxOf(0, (content?.width ?: 0) - container.width)
    val offset = container.scrollX.coerceIn(0, maximum)
    // Right-to-left content rests at the far end of the scroll range.
    val rest = if (layoutDirection == View.LAYOUT_DIRECTION_RTL) maximum else 0
    val shift = (offset - rest).toFloat()
    if (translationX != shift) translationX = shift
  }
}

class HybridNativeStickyOffset private constructor(
  private val view: StickyOffsetGroup,
  override val nativeState: ViewState,
) : HybridNativeStickyOffsetSpec(), NativeView, ViewOperations by nativeState {
  override var enabled: Boolean = true
    set(value) {
      field = value
      view.pinned = value
    }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativeStickyOffsetSpec.Companion {
    override fun constructor(): HybridNativeStickyOffset {
      val view = StickyOffsetGroup(AndroidHost.context)
      return HybridNativeStickyOffset(view, ViewState(view))
    }
  }
}
