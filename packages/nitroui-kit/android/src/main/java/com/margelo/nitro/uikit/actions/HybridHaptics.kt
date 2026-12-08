package com.margelo.nitro.uikit

import android.os.Build
import android.view.HapticFeedbackConstants
import com.margelo.nitro.renderer.AndroidHost

class HybridHaptics : HybridHapticsSpec() {
  /** Uses the view feedback API, which follows the system touch-feedback setting and needs no permission. */
  override fun impact(style: String) {
    val view = runCatching { AndroidHost.activity }.getOrNull()?.window?.decorView ?: return
    val feedback = when (style) {
      "heavy" -> HapticFeedbackConstants.LONG_PRESS
      "medium" ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) HapticFeedbackConstants.CONFIRM
        else HapticFeedbackConstants.VIRTUAL_KEY
      else -> HapticFeedbackConstants.KEYBOARD_TAP
    }
    view.performHapticFeedback(feedback)
  }

  override fun selection() {
    val view = runCatching { AndroidHost.activity }.getOrNull()?.window?.decorView ?: return
    val feedback =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) HapticFeedbackConstants.SEGMENT_TICK
      else HapticFeedbackConstants.CLOCK_TICK
    view.performHapticFeedback(feedback)
  }

  override fun notify(type: String) {
    val view = runCatching { AndroidHost.activity }.getOrNull()?.window?.decorView ?: return
    val feedback = when {
      Build.VERSION.SDK_INT < Build.VERSION_CODES.R -> HapticFeedbackConstants.LONG_PRESS
      type == "error" || type == "warning" -> HapticFeedbackConstants.REJECT
      else -> HapticFeedbackConstants.CONFIRM
    }
    view.performHapticFeedback(feedback)
  }

  companion object : HybridHapticsSpec.Companion {
    override fun constructor() = HybridHaptics()
  }
}
