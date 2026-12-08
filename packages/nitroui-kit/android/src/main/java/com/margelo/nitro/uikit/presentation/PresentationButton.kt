package com.margelo.nitro.uikit

import android.app.AlertDialog
import android.content.Context
import android.content.DialogInterface
import android.content.res.Configuration
import android.graphics.Color
import android.view.View
import android.widget.Button
import com.margelo.nitro.renderer.LayoutNode
import com.margelo.nitro.renderer.ViewState
import kotlin.math.roundToInt

internal class PresentationButton(context: Context) : Button(context) {
  private val defaultTextColors = textColors
  private val defaultHorizontalPadding = (16f * resources.displayMetrics.density).roundToInt()
  var sizeChanged: (() -> Unit)? = null
  var contentSizeChanged: (() -> Unit)? = null
  private var fontSize = 17f
  private val defaultTypeface = typeface
  private var asset: String? = null
  private var weight: String? = null

  init {
    stateListAnimator = null
    elevation = 0f
    super.setPadding(defaultHorizontalPadding, 0, defaultHorizontalPadding, 0)
  }

  override fun setPadding(left: Int, top: Int, right: Int, bottom: Int) {
    // Match iOS PresentationTrigger's 16pt horizontal insets even when a 1pt border supplies tiny insets.
    super.setPadding(
      maxOf(left, defaultHorizontalPadding),
      top,
      maxOf(right, defaultHorizontalPadding),
      bottom,
    )
  }

  fun updateTitle(title: String, size: Double, color: Double?, fontAsset: String?, fontWeight: String?) {
    val nextSize = size.toFloat()
    val faceChanged = asset != fontAsset || weight != fontWeight
    if (faceChanged) {
      asset = fontAsset
      weight = fontWeight
      typeface = if (asset != null || weight != null) themeTypeface(context, asset, weight) else defaultTypeface
    }
    if (text.toString() != title || fontSize != nextSize || faceChanged) {
      text = title
      fontSize = nextSize
      textSize = fontSize
      sizeChanged?.invoke()
    }
    if (color == null) {
      setTextColor(defaultTextColors)
    } else {
      val rgba = color.toLong().toInt()
      setTextColor((rgba ushr 8) or (rgba shl 24))
    }
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    textSize = fontSize
    sizeChanged?.invoke()
    post { contentSizeChanged?.invoke() }
  }
}

/**
 * Platform Theme_Material_*_Dialog_Alert buttons resolve against Material 3 host attributes as
 * white-on-white in light mode and dark-purple-on-gray in dark mode. Apply legible colors explicitly.
 */
internal fun styleDialogButtons(dialog: AlertDialog, dark: Boolean) {
  val actionTint = selectionEnabledTint(if (dark) Color.rgb(120, 178, 255) else Color.rgb(0, 84, 198))
  val cancelTint = selectionEnabledTint(if (dark) Color.rgb(212, 214, 222) else Color.rgb(63, 66, 74))
  dialog.getButton(DialogInterface.BUTTON_POSITIVE)?.setTextColor(actionTint)
  dialog.getButton(DialogInterface.BUTTON_NEUTRAL)?.setTextColor(actionTint)
  dialog.getButton(DialogInterface.BUTTON_NEGATIVE)?.setTextColor(cancelTint)
}

internal fun measuredPresentationButton(button: PresentationButton): ViewState {
  val measure = LayoutNode.Measure { width, widthMode, height, heightMode ->
    val density = button.resources.displayMetrics.density
    fun spec(value: Float, mode: Int): Int = when (mode) {
      1 -> View.MeasureSpec.makeMeasureSpec((value * density).roundToInt(), View.MeasureSpec.EXACTLY)
      2 -> View.MeasureSpec.makeMeasureSpec((value * density).roundToInt(), View.MeasureSpec.AT_MOST)
      else -> View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
    }
    button.measure(spec(width, widthMode), spec(height, heightMode))
    val measuredWidth = button.measuredWidth / density
    val measuredHeight = button.measuredHeight / density
    (measuredWidth.toRawBits().toLong() shl 32) or (measuredHeight.toRawBits().toLong() and 0xffffffffL)
  }
  return ViewState(button, measure).also { state ->
    button.sizeChanged = state.layoutNode::markDirty
  }
}
