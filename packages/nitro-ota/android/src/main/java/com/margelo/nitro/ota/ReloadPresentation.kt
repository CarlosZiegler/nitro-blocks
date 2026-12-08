package com.margelo.nitro.ota

import android.animation.ValueAnimator
import android.graphics.Bitmap
import android.graphics.drawable.BitmapDrawable
import android.os.Handler
import android.provider.Settings
import android.view.View
import android.view.animation.DecelerateInterpolator
import androidx.core.animation.doOnEnd
import androidx.core.view.OneShotPreDrawListener
import androidx.core.view.doOnPreDraw
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver

/** One main-thread reload and its outgoing screenshot, owned by the originating window. */
internal class ReloadPresentation(
  private val decor: View,
  private val lifecycle: Lifecycle,
  private val main: Handler,
  private val onPresented: () -> Unit,
  private val onClosed: (bundleSelected: Boolean) -> Unit,
) : View.OnAttachStateChangeListener {
  private var closed = false
  private var bundleSelected = false
  private var preDraw: OneShotPreDrawListener? = null
  private var cover: BitmapDrawable? = null
  private var fade: ValueAnimator? = null
  private val timeout = Runnable { close() }
  private val lifecycleObserver = LifecycleEventObserver { _, event ->
    if (event == Lifecycle.Event.ON_DESTROY) close()
  }
  private val presented = Runnable {
    onPresented()
    if (!closed) fadeOut()
  }
  private val awaitFrame = Runnable {
    if (decor.isAttachedToWindow) {
      preDraw = decor.doOnPreDraw {
        preDraw = null
        main.post(presented)
      }
    } else {
      close()
    }
  }

  fun start() {
    decor.addOnAttachStateChangeListener(this)
    lifecycle.addObserver(lifecycleObserver)
    // Keep this deadline through capture, root mounting, pre-draw and the fade.
    main.postDelayed(timeout, 10_000)
  }

  /** Takes ownership of the bitmap even if its capture finished after cancellation. */
  fun showSnapshot(bitmap: Bitmap?): Boolean {
    if (closed || bundleSelected) {
      bitmap?.recycle()
      return false
    }
    cover = bitmap?.let {
      BitmapDrawable(decor.resources, it).apply {
        setBounds(0, 0, decor.width, decor.height)
        decor.overlay.add(this)
      }
    }
    return true
  }

  fun bundleSelected() {
    if (closed || bundleSelected) return
    bundleSelected = true
    // The host mounts the new root later in this main-thread message.
    main.post(awaitFrame)
  }

  override fun onViewAttachedToWindow(view: View) = Unit

  override fun onViewDetachedFromWindow(view: View) = close()

  fun close() {
    if (closed) return
    closed = true
    main.removeCallbacks(timeout)
    main.removeCallbacks(awaitFrame)
    main.removeCallbacks(presented)
    preDraw?.removeListener()
    preDraw = null
    decor.removeOnAttachStateChangeListener(this)
    lifecycle.removeObserver(lifecycleObserver)
    fade?.removeAllListeners()
    fade?.cancel()
    fade = null
    cover?.let {
      decor.overlay.remove(it)
      it.bitmap.recycle()
    }
    cover = null
    onClosed(bundleSelected)
  }

  private fun fadeOut() {
    val drawable = cover ?: return close()
    val scale = runCatching {
      Settings.Global.getFloat(decor.context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    }.getOrDefault(1f)
    if (scale == 0f) return close()
    val animator = ValueAnimator.ofInt(255, 0).apply {
      duration = 250
      interpolator = DecelerateInterpolator()
      addUpdateListener {
        drawable.alpha = it.animatedValue as Int
        decor.invalidate()
      }
      doOnEnd { close() }
    }
    fade = animator
    animator.start()
  }
}
