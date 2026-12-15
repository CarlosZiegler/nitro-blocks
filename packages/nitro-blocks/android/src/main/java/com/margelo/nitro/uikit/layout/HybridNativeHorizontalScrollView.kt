package com.margelo.nitro.uikit

import android.content.Context
import android.graphics.Canvas
import android.view.MotionEvent
import android.widget.HorizontalScrollView
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

private class NitroHorizontalScrollView(context: Context) : HorizontalScrollView(context) {
  init {
    clipChildren = false
    clipToPadding = false
  }

  // ViewState configures child clipping for generic ViewGroups. This view clips at the viewport.
  override fun setClipChildren(clipChildren: Boolean) {
    super.setClipChildren(false)
    invalidate()
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    return isEnabled && super.dispatchTouchEvent(event)
  }

  override fun dispatchDraw(canvas: Canvas) {
    if ((tag as? ViewState)?.clipsToBounds != true) {
      super.dispatchDraw(canvas)
      return
    }

    val save = canvas.save()
    canvas.clipRect(scrollX, scrollY, scrollX + width, scrollY + height)
    super.dispatchDraw(canvas)
    canvas.restoreToCount(save)
  }
}

class HybridNativeHorizontalScrollView private constructor(
  private val view: HorizontalScrollView,
  override val nativeState: ViewState,
) : HybridNativeHorizontalScrollViewSpec(), NativeView, ViewOperations by nativeState {
  override var showsIndicator: Boolean
    get() = view.isHorizontalScrollBarEnabled
    set(value) { view.isHorizontalScrollBarEnabled = value }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativeHorizontalScrollViewSpec.Companion {
    override fun constructor(): HybridNativeHorizontalScrollView {
      val view = NitroHorizontalScrollView(AndroidHost.context)
      return HybridNativeHorizontalScrollView(view, ViewState(view))
    }
  }
}
