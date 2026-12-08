package com.margelo.nitro.uikit

import android.animation.ObjectAnimator
import android.app.Activity
import android.app.Application
import android.content.Context
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.Window
import android.view.WindowManager
import android.view.animation.OvershootInterpolator
import android.widget.LinearLayout
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import java.util.WeakHashMap

private object SecureWindows {
  private data class Lease(var references: Int, val wasSecure: Boolean)
  private val leases = WeakHashMap<Window, Lease>()
  private val additionalRoots = WeakHashMap<View, Lease>()

  // Dialogs and popups can host the passcode in a separate WindowManager root.
  fun acquire(root: View) {
    val existing = additionalRoots[root]
    if (existing != null) { existing.references++; return }
    val params = root.layoutParams as? WindowManager.LayoutParams ?: return
    val secure = (params.flags and WindowManager.LayoutParams.FLAG_SECURE) != 0
    if (!secure) update(root, params, secure = true)
    additionalRoots[root] = Lease(1, secure)
  }

  fun release(root: View) {
    val lease = additionalRoots[root] ?: return
    if (--lease.references > 0) return
    additionalRoots.remove(root)
    val params = root.layoutParams as? WindowManager.LayoutParams ?: return
    if (!lease.wasSecure) update(root, params, secure = false)
  }

  private fun update(root: View, params: WindowManager.LayoutParams, secure: Boolean) {
    val manager = root.context.getSystemService(WindowManager::class.java) ?: return
    val flag = WindowManager.LayoutParams.FLAG_SECURE
    params.flags = if (secure) params.flags or flag else params.flags and flag.inv()
    try {
      manager.updateViewLayout(root, params)
    } catch (error: IllegalArgumentException) {
      // A departing dialog's root can already have been removed from WindowManager.
      if (secure && root.isAttachedToWindow) throw error
    }
  }

  fun acquire(window: Window) {
    val active = leases[window]
    if (active != null) { active.references++; return }
    val flag = WindowManager.LayoutParams.FLAG_SECURE
    leases[window] = Lease(1, (window.attributes.flags and flag) != 0)
    window.addFlags(flag)
  }

  fun release(window: Window) {
    val lease = leases[window] ?: return
    if (--lease.references > 0) return
    leases.remove(window)
    if (!lease.wasSecure) window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
  }
}

private class PasscodeDotsLayout(context: Context) : LinearLayout(context), Application.ActivityLifecycleCallbacks {
  var duration = 0.22
  var reducedMotion = false
    set(value) { field = value; if (value) stopMotion() }
  var privacy = false
    set(value) { field = value; updateWindow() }
  var deactivate: (() -> Unit)? = null
  private var activity: Activity? = null
  private var secured: Window? = null
  private var securedRoot: View? = null
  private var content: PasscodeDotsContent? = null
  private var shake: ObjectAnimator? = null

  init {
    orientation = HORIZONTAL
    gravity = Gravity.CENTER
    minimumHeight = context.fintechDp(36)
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
    isFocusable = true
  }

  fun render(next: PasscodeDotsContent?) {
    if (next == null) return
    val previous = content
    content = next
    contentDescription = next.label
    val count = next.length.toInt().coerceIn(0, 12)
    if (childCount != count) {
      stopMotion()
      removeAllViews()
      repeat(count) {
        val dot = View(context)
        dot.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        val size = context.fintechDp(12)
        val spacing = context.fintechDp(if (count > 8) 3 else 6)
        addView(dot, LayoutParams(size, size).apply { marginStart = spacing; marginEnd = spacing })
        dot.background = fintechShape(radius = size / 2f)
      }
    }
    for (index in 0 until childCount) {
      val dot = getChildAt(index)
      val filled = index < next.filled
      val color = selectionColor(if (next.invalid) next.errorColor else if (filled) next.activeColor else next.inactiveColor)
      val alpha = if (filled) Color.alpha(color) else (Color.alpha(color) * 0.35f).toInt()
      (dot.background as android.graphics.drawable.GradientDrawable).setColor((color and 0xffffff) or (alpha shl 24))
      if (!reducedMotion && duration > 0 && filled && index >= (previous?.filled ?: 0.0)) {
        dot.animate().cancel()
        dot.scaleX = 0.82f
        dot.scaleY = 0.82f
        dot.animate().scaleX(1f).scaleY(1f).setInterpolator(OvershootInterpolator(0.6f))
          .setDuration((duration * 1000).toLong()).start()
      }
    }
    if (!reducedMotion && duration > 0 && next.errorRevision != (previous?.errorRevision ?: 0.0)) {
      shake?.cancel()
      shake = fintechShake(this, duration)
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    activity = runCatching { AndroidHost.activity }.getOrNull()
    activity?.application?.registerActivityLifecycleCallbacks(this)
    updateWindow()
  }

  override fun onDetachedFromWindow() {
    activity?.application?.unregisterActivityLifecycleCallbacks(this)
    activity = null
    updateWindow(attached = false)
    stopMotion()
    super.onDetachedFromWindow()
  }

  private fun updateWindow(attached: Boolean = isAttachedToWindow) {
    val next = if (privacy && attached) activity?.window else null
    if (secured !== next) {
      secured?.let(SecureWindows::release)
      secured = next
      next?.let(SecureWindows::acquire)
    }
    val otherRoot = rootView.takeIf { privacy && attached && it !== next?.decorView }
    if (securedRoot !== otherRoot) {
      securedRoot?.let(SecureWindows::release)
      securedRoot = otherRoot
      otherRoot?.let(SecureWindows::acquire)
    }
  }

  private fun stopMotion() {
    shake?.cancel()
    shake = null
    translationX = 0f
    for (index in 0 until childCount) {
      val dot = getChildAt(index)
      dot.animate().cancel()
      dot.scaleX = 1f
      dot.scaleY = 1f
    }
  }

  override fun onActivityStopped(activity: Activity) { if (activity === this.activity) deactivate?.invoke() }
  override fun onActivityCreated(activity: Activity, state: Bundle?) = Unit
  override fun onActivityStarted(activity: Activity) = Unit
  override fun onActivityResumed(activity: Activity) = Unit
  override fun onActivityPaused(activity: Activity) = Unit
  override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) = Unit
  override fun onActivityDestroyed(activity: Activity) = Unit
}

class HybridNativePasscodeDots private constructor(
  private val dots: PasscodeDotsLayout,
  override val nativeState: ViewState,
) : HybridNativePasscodeDotsSpec(), NativeView, ViewOperations by nativeState {
  override var content: PasscodeDotsContent? = null
    set(value) { field = value; dots.render(value) }
  override var reducedMotion = false
    set(value) { field = value; dots.reducedMotion = value }
  override var duration = 0.22
    set(value) { field = value; dots.duration = value }
  override var privacy = false
    set(value) { field = value; dots.privacy = value }
  override var coverColor = 0.0
  override var onDeactivate: Callback<() -> Unit>? = null

  init {
    nativeState.bind(this)
    dots.deactivate = { runCatching { onDeactivate?.callSync() } }
  }

  companion object : HybridNativePasscodeDotsSpec.Companion {
    override fun constructor(): HybridNativePasscodeDots {
      val dots = PasscodeDotsLayout(selectionContext())
      return HybridNativePasscodeDots(dots, ViewState(dots, selectionMeasure(dots)))
    }
  }
}
