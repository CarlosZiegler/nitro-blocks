package com.margelo.nitro.uikit

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Shader
import android.view.View
import android.view.ViewGroup
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.min
import kotlin.math.roundToInt

/** Draws an alpha fade over the wrapped platform scroll view on the UI thread. */
private class ScrollShadowGroup(context: Context) : NitroViewGroup(context) {
  var fadeSize = 24.0
  var horizontal = false
  var visibility = ScrollShadowVisibility.AUTO
  private val fade = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_OUT) }
  private var lastLength = 0f
  private var lastHorizontal = false

  override fun onViewAdded(child: View) {
    super.onViewAdded(child)
    child.setOnScrollChangeListener { _, _, _, _, _ -> invalidate() }
  }

  override fun onViewRemoved(child: View) {
    child.setOnScrollChangeListener(null)
    super.onViewRemoved(child)
  }

  override fun dispatchDraw(canvas: Canvas) {
    val scroll = getChildAt(0) as? ViewGroup
    val size = (fadeSize * resources.displayMetrics.density).toFloat()
    if (scroll == null || !size.isFinite() || size <= 0f || visibility == ScrollShadowVisibility.NEVER) {
      super.dispatchDraw(canvas)
      return
    }

    val axis = if (horizontal) scroll.width else scroll.height
    val child = scroll.getChildAt(0)
    val content = if (horizontal) child?.width else child?.height
    val offset = if (horizontal) scroll.scrollX else scroll.scrollY
    val overflow = (content ?: 0) - axis
    val always = visibility == ScrollShadowVisibility.ALWAYS
    val leading = if (always) 1f else if (overflow > 0) (offset / size).coerceIn(0f, 1f) else 0f
    val trailing = if (always) 1f else if (overflow > 0) ((overflow - offset) / size).coerceIn(0f, 1f) else 0f
    val length = min(size, axis / 2f)
    if (length <= 0f || (leading == 0f && trailing == 0f)) {
      super.dispatchDraw(canvas)
      return
    }

    if (length != lastLength || horizontal != lastHorizontal) {
      fade.shader = LinearGradient(
        0f, 0f, if (horizontal) length else 0f, if (horizontal) 0f else length,
        Color.BLACK, Color.TRANSPARENT, Shader.TileMode.CLAMP,
      )
      lastLength = length
      lastHorizontal = horizontal
    }
    val layer = canvas.saveLayer(0f, 0f, width.toFloat(), height.toFloat(), null)
    super.dispatchDraw(canvas)
    val right = if (horizontal) length else scroll.width.toFloat()
    val bottom = if (horizontal) scroll.height.toFloat() else length
    canvas.translate(scroll.left.toFloat(), scroll.top.toFloat())
    drawEdge(canvas, leading, right, bottom)
    if (horizontal) {
      canvas.translate(axis.toFloat(), 0f)
      canvas.scale(-1f, 1f)
    } else {
      canvas.translate(0f, axis.toFloat())
      canvas.scale(1f, -1f)
    }
    drawEdge(canvas, trailing, right, bottom)
    canvas.restoreToCount(layer)
  }

  private fun drawEdge(canvas: Canvas, strength: Float, right: Float, bottom: Float) {
    if (strength <= 0f) return
    fade.alpha = (strength * 255).roundToInt()
    canvas.drawRect(0f, 0f, right, bottom, fade)
  }
}

class HybridNativeScrollShadow private constructor(
  private val view: ScrollShadowGroup,
  override val nativeState: ViewState,
) : HybridNativeScrollShadowSpec(), NativeView, ViewOperations by nativeState {
  override var size: Double = 24.0
    set(value) { field = value; view.fadeSize = value }
  override var orientation: ScrollShadowOrientation = ScrollShadowOrientation.VERTICAL
    set(value) { field = value; view.horizontal = value == ScrollShadowOrientation.HORIZONTAL }
  override var visibility: ScrollShadowVisibility = ScrollShadowVisibility.AUTO
    set(value) { field = value; view.visibility = value }

  init {
    nativeState.bind(this)
    view.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    view.invalidate()
  }

  companion object : HybridNativeScrollShadowSpec.Companion {
    override fun constructor(): HybridNativeScrollShadow {
      val view = ScrollShadowGroup(AndroidHost.context)
      return HybridNativeScrollShadow(view, ViewState(view))
    }
  }
}
