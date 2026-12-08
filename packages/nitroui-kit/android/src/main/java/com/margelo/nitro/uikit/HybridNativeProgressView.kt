package com.margelo.nitro.uikit

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.os.Build
import android.view.Gravity
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.FrameLayout
import android.widget.ProgressBar
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.LayoutNode
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.roundToInt

private class StaticSpinnerView(context: Context) : View(context) {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
    color = Color.BLACK
  }
  private val arcBounds = RectF()

  var indicatorColor: Int = Color.BLACK
    set(value) {
      if (field == value) return
      field = value
      paint.color = value
      invalidate()
    }

  init {
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val side = minOf(width, height).toFloat()
    if (side <= 0f) return
    val stroke = maxOf(2f, side * 0.12f)
    paint.strokeWidth = stroke
    val inset = stroke / 2f
    val left = (width - side) / 2f + inset
    val top = (height - side) / 2f + inset
    arcBounds.set(left, top, left + side - stroke, top + side - stroke)
    canvas.drawArc(arcBounds, -90f, 270f, false, paint)
  }
}

private class ProgressHostView(context: Context) : FrameLayout(context) {
  val bar = ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal).apply {
    max = 1000
    isIndeterminate = false
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
  }
  val spinner = ProgressBar(context, null, android.R.attr.progressBarStyle).apply {
    isIndeterminate = true
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
  }
  val staticSpinner = StaticSpinnerView(context).apply {
    visibility = View.GONE
  }

  var currentMode = "bar"
  var currentSize = "md"
  var currentProgress = 0f
  var spokenValue: String? = null
  var spokenBusy: String? = null

  init {
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
    addView(bar, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT, Gravity.CENTER))
    addView(spinner, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT, Gravity.CENTER))
    addView(staticSpinner, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT, Gravity.CENTER))
    accessibilityDelegate = object : AccessibilityDelegate() {
      override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(host, info)
        info.className = ProgressBar::class.java.name
        val node = AccessibilityNodeInfoCompat.wrap(info)
        if (currentMode == "spinner") {
          val nativeBusy = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            spinner.stateDescription
          } else {
            null
          }
          node.stateDescription = spokenBusy ?: nativeBusy
        } else {
          info.rangeInfo = AccessibilityNodeInfo.RangeInfo.obtain(
            AccessibilityNodeInfo.RangeInfo.RANGE_TYPE_FLOAT,
            0f,
            1f,
            currentProgress,
          )
          node.stateDescription = spokenValue
        }
      }
    }
  }

  fun barHeightDp(): Float = when (currentSize) {
    "sm" -> 4f
    "lg" -> 10f
    else -> 6f
  }

  fun spinnerDiameterDp(): Float = when (currentSize) {
    "sm" -> 20f
    "lg" -> 37f
    else -> 28f
  }
}

class HybridNativeProgressView private constructor(
  private val host: ProgressHostView,
  override val nativeState: ViewState,
) : HybridNativeProgressViewSpec(), NativeView, ViewOperations by nativeState {
  override var mode: String = "bar"
    set(value) {
      if (field == value) return
      field = value
      host.currentMode = value
      nativeState.layoutNode.markDirty()
    }
  override var progress: Double = 0.0
  override var size: String = "md"
    set(value) {
      if (field == value) return
      field = value
      host.currentSize = value
      nativeState.layoutNode.markDirty()
    }
  override var animating: Boolean = true
  override var label: String = ""
  override var valueText: String? = null
  override var busyLabel: String? = null
  override var trackColor: Double? = null
  override var indicatorColor: Double? = null

  init {
    nativeState.bind(this)
    afterUpdate()
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    val isSpinner = mode == "spinner"
    val clamped = progress.coerceIn(0.0, 1.0).toFloat()
    host.currentMode = mode
    host.currentSize = size
    host.currentProgress = clamped
    host.spokenValue = valueText ?: "${(clamped * 100f).roundToInt()}%"
    host.spokenBusy = busyLabel
    host.contentDescription = label

    val indicator = indicatorColor?.rgbaToArgb() ?: Color.BLACK
    val track = trackColor?.rgbaToArgb() ?: Color.LTGRAY

    host.bar.visibility = if (isSpinner) View.GONE else View.VISIBLE
    host.spinner.visibility = if (isSpinner && animating) View.VISIBLE else View.GONE
    host.staticSpinner.visibility = if (isSpinner && !animating) View.VISIBLE else View.GONE

    if (isSpinner) {
      host.spinner.indeterminateTintList = ColorStateList.valueOf(indicator)
      host.staticSpinner.indicatorColor = indicator
    } else {
      host.bar.setProgress((clamped * 1000f).roundToInt(), animating)
      host.bar.progressTintList = ColorStateList.valueOf(indicator)
      host.bar.progressBackgroundTintList = ColorStateList.valueOf(track)
    }
  }

  private fun Double.rgbaToArgb(): Int {
    val rgba = toLong().toInt()
    return (rgba ushr 8) or (rgba shl 24)
  }

  companion object : HybridNativeProgressViewSpec.Companion {
    override fun constructor(): HybridNativeProgressView {
      val host = ProgressHostView(AndroidHost.context)
      val measure = LayoutNode.Measure { width, widthMode, height, heightMode ->
        val measuredWidth: Float
        val measuredHeight: Float
        if (host.currentMode == "spinner") {
          val side = host.spinnerDiameterDp()
          measuredWidth = when (widthMode) {
            1 -> width
            2 -> minOf(width, side)
            else -> side
          }
          measuredHeight = when (heightMode) {
            1 -> height
            2 -> minOf(height, side)
            else -> side
          }
        } else {
          val barHeight = host.barHeightDp()
          measuredWidth = when (widthMode) {
            1, 2 -> width
            else -> 160f
          }
          measuredHeight = when (heightMode) {
            1 -> height
            2 -> minOf(height, barHeight)
            else -> barHeight
          }
        }
        (measuredWidth.toRawBits().toLong() shl 32) or (measuredHeight.toRawBits().toLong() and 0xffffffffL)
      }
      return HybridNativeProgressView(host, ViewState(host, measure))
    }
  }
}
