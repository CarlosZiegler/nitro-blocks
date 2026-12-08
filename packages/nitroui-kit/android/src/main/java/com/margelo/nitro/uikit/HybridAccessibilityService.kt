package com.margelo.nitro.uikit

import android.app.AlertDialog
import android.database.ContentObserver
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.lifecycle.Lifecycle
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost

class HybridAccessibilityService : HybridAccessibilityServiceSpec() {
  private var alert: AlertDialog? = null

  @Suppress("DEPRECATION")
  override fun announce(message: String) {
    runCatching { AndroidHost.activity }.getOrNull()?.window?.decorView?.announceForAccessibility(message)
  }

  override fun isReduceTransparencyEnabled(): Boolean = false

  override fun observeReduceTransparency(onChange: Callback<() -> Unit>): Callback<() -> Unit> =
    Callback.native {}

  /** "Remove animations" and a zero animator duration scale both turn animators off. */
  override fun isReduceMotionEnabled(): Boolean {
    val resolver = runCatching { AndroidHost.context.contentResolver }.getOrNull() ?: return false
    val scale = Settings.Global.getFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    return scale == 0f
  }

  override fun observeReduceMotion(onChange: Callback<() -> Unit>): Callback<() -> Unit> {
    val resolver = runCatching { AndroidHost.context.contentResolver }.getOrNull()
      ?: return Callback.native {}
    val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
      override fun onChange(selfChange: Boolean) {
        onChange.callOnUI()
      }
    }
    resolver.registerContentObserver(
      Settings.Global.getUriFor(Settings.Global.ANIMATOR_DURATION_SCALE), false, observer)
    return Callback.native { resolver.unregisterContentObserver(observer) }
  }

  override fun cancelConfirmation() {
    alert?.dismiss()
    alert = null
  }

  override fun confirm(
    message: String,
    approveLabel: String,
    cancelLabel: String,
    onResult: Callback<(approved: Boolean) -> Unit>,
  ) {
    val activity = runCatching { AndroidHost.activity }.getOrNull()
    if (activity == null || !activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) ||
      activity.isFinishing || alert?.isShowing == true
    ) {
      onResult.callOnUI(false)
      return
    }

    var approved = false
    val dialog = AlertDialog.Builder(activity)
      .setMessage(message)
      .setNegativeButton(cancelLabel, null)
      .setPositiveButton(approveLabel) { _, _ -> approved = true }
      .create()
    dialog.setOnDismissListener {
      if (alert === dialog) alert = null
      onResult.callOnUI(approved)
    }
    alert = dialog
    dialog.show()
  }

  companion object : HybridAccessibilityServiceSpec.Companion {
    override fun constructor() = HybridAccessibilityService()
  }
}
