package com.margelo.nitro.uikit

import android.animation.ObjectAnimator
import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.View
import kotlin.math.roundToInt

internal fun Context.fintechDp(value: Number): Int =
  (value.toFloat() * resources.displayMetrics.density).roundToInt()

internal fun fintechShape(color: Int = Color.TRANSPARENT, radius: Float): GradientDrawable =
  GradientDrawable().apply { setColor(color); cornerRadius = radius }

internal fun fintechShake(view: View, duration: Double): ObjectAnimator =
  ObjectAnimator.ofFloat(view, View.TRANSLATION_X, 0f, -6f, 5f, -3f, 2f, 0f).apply {
    val density = view.resources.displayMetrics.density
    setFloatValues(0f, -6 * density, 5 * density, -3 * density, 2 * density, 0f)
    this.duration = (duration * 1000).toLong()
    start()
  }
