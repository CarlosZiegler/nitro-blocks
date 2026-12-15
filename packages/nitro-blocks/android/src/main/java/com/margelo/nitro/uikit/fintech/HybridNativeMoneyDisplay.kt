package com.margelo.nitro.uikit

import android.animation.ObjectAnimator
import android.content.Context
import android.graphics.Typeface
import android.text.Layout
import android.text.Spannable
import android.text.SpannableString
import android.text.TextPaint
import android.text.style.RelativeSizeSpan
import android.util.TypedValue
import android.view.Gravity
import android.widget.TextView
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

private class MoneyText(context: Context) : TextView(context) {
  var compact = false
    set(value) { if (field != value) { field = value; configureSize(); requestLayout() } }
  var shake: ObjectAnimator? = null

  init {
    isSingleLine = true
    includeFontPadding = false
    typeface = Typeface.create("sans-serif", Typeface.BOLD)
    fontFeatureSettings = "tnum"
    configureSize()
  }

  private fun configureSize() {
    gravity = if (compact) Gravity.END or Gravity.CENTER_VERTICAL else Gravity.CENTER
    minHeight = if (compact) 0 else context.fintechDp(62)
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val metrics = resources.displayMetrics
    val preferred = TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_SP, if (compact) 16f else 54f, metrics,
    )
    val fittingPaint = TextPaint(paint).apply { textSize = preferred }
    val desired = Layout.getDesiredWidth(text, fittingPaint)
    val available = (MeasureSpec.getSize(widthMeasureSpec) - paddingLeft - paddingRight).coerceAtLeast(1)
    val size = if (MeasureSpec.getMode(widthMeasureSpec) == MeasureSpec.UNSPECIFIED || desired <= available) {
      preferred
    } else {
      (preferred * available / desired).coerceAtLeast(1f)
    }
    if (textSize != size) setTextSize(TypedValue.COMPLEX_UNIT_PX, size)
    super.onMeasure(widthMeasureSpec, heightMeasureSpec)
  }

  fun render(content: MoneyDisplayContent?) {
    if (content == null) return
    val start = content.fractionStart.toInt()
    val end = content.fractionEnd.toInt()
    text = SpannableString(content.text).apply {
      if (start >= 0 && end <= length && end > start) {
        setSpan(RelativeSizeSpan(0.57f), start, end, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE)
      }
    }
    setTextColor(selectionColor(content.color))
    contentDescription = "${content.label}, ${content.text}"
  }

  override fun onDetachedFromWindow() { stopShake(); super.onDetachedFromWindow() }

  fun stopShake() {
    shake?.cancel()
    shake = null
    translationX = 0f
  }
}

class HybridNativeMoneyDisplay private constructor(
  private val label: MoneyText,
  override val nativeState: ViewState,
) : HybridNativeMoneyDisplaySpec(), NativeView, ViewOperations by nativeState {
  override var duration = 0.22
  override var compact = false
    set(value) { field = value; label.compact = value; nativeState.layoutNode.markDirty() }
  override var reducedMotion = false
    set(value) { field = value; if (value) label.stopShake() }
  override var content: MoneyDisplayContent? = null
    set(value) {
      val begin = value?.danger == true && field?.danger == false
      field = value
      label.render(value)
      nativeState.layoutNode.markDirty()
      if (begin && !reducedMotion && duration > 0) {
        label.stopShake()
        label.shake = fintechShake(label, duration)
      }
    }

  init { nativeState.bind(this) }

  companion object : HybridNativeMoneyDisplaySpec.Companion {
    override fun constructor(): HybridNativeMoneyDisplay {
      val label = MoneyText(selectionContext())
      return HybridNativeMoneyDisplay(label, ViewState(label, selectionMeasure(label)))
    }
  }
}
