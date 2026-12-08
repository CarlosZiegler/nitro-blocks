package com.margelo.nitro.uikit

import android.content.Context
import android.view.MotionEvent
import android.view.View
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import java.lang.ref.WeakReference

/**
 * Tracks a sheet on every frame. A riding view moves with the sheet's top edge (its layout puts
 * its bottom edge at the container's bottom) and fades out between the two highest detents. A
 * scrim stays in place, fades in over the same range, and lowers the sheet when tapped. While
 * faded out (or, for the scrim, always) it is hidden from TalkBack, and a faded-out view lets
 * touches through.
 */
internal class SheetFollowerLayout(context: Context) : NitroViewGroup(context), SheetObserver {
  var effect = SheetFollowerEffect.RIDE
    set(value) {
      if (field == value) return
      field = value
      refresh()
    }
  var maxOpacity = 1f
    set(value) {
      field = value
      refresh()
    }
  var mirrorForRightToLeft = false
    set(value) {
      field = value
      refresh()
    }
  private var sheetReference = WeakReference<PersistentSheetLayout>(null)
  var sheet: PersistentSheetLayout?
    get() = sheetReference.get()
    set(value) {
      val previous = sheetReference.get()
      if (previous === value) return
      previous?.removeObserver(this)
      sheetReference = WeakReference(value)
      if (value != null) value.addObserver(this) else refresh()
    }
  /** Whether the view is visible enough to take touches. */
  var interactive = true
    private set
  private var fading = false

  override val dimsContent: Boolean get() = effect == SheetFollowerEffect.SCRIM

  init {
    setOnClickListener { sheet?.lowerFromTop(SheetReason.SCRIM) }
    isClickable = false
    // The layout engine places views left to right; a new frame changes the mirrored offset.
    addOnLayoutChangeListener { _, left, _, right, _, oldLeft, _, oldRight, _ ->
      if (mirrorForRightToLeft && (left != oldLeft || right != oldRight)) refresh()
    }
  }

  private fun refresh() {
    val current = sheet
    if (current != null) sheetDidUpdate(current) else apply(0f, if (effect == SheetFollowerEffect.SCRIM) 0f else 1f, false)
  }

  override fun sheetDidUpdate(sheet: PersistentSheetLayout) {
    val fade = SheetSnap.topFade(sheet.visibleHeight, sheet.heights)
    when (effect) {
      SheetFollowerEffect.RIDE -> apply(sheet.visibleHeight, 1 - fade, sheet.crossfading)
      SheetFollowerEffect.SCRIM -> apply(0f, fade, sheet.crossfading)
    }
  }

  /** Translations always apply at once; with `crossfade` the opacity eases there over 200 ms. */
  private fun apply(rise: Float, fade: Float, crossfade: Boolean) {
    translationX = mirrorOffset()
    translationY = -rise
    val scrim = effect == SheetFollowerEffect.SCRIM
    val opacity = if (scrim) fade * maxOpacity else fade
    if (crossfade) {
      fading = true
      animate().alpha(opacity).setDuration(200).withEndAction { fading = false }
    } else {
      // A drag or a spring frame sets the opacity directly and replaces a running crossfade.
      if (fading) {
        animate().cancel()
        fading = false
      }
      alpha = opacity
    }
    interactive = fade > 0.01f
    isClickable = scrim && interactive
    // The scrim is decoration: escape and the handle lower the sheet for assistive technologies.
    importantForAccessibility =
      if (scrim || !interactive) IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS else IMPORTANT_FOR_ACCESSIBILITY_AUTO
  }

  /** In a right-to-left layout, the offset that mirrors the frame within its container. */
  private fun mirrorOffset(): Float {
    if (!mirrorForRightToLeft || layoutDirection != LAYOUT_DIRECTION_RTL) return 0f
    val container = parent as? View ?: return 0f
    return (container.width - left - right).toFloat()
  }

  override fun onRtlPropertiesChanged(layoutDirection: Int) {
    super.onRtlPropertiesChanged(layoutDirection)
    if (mirrorForRightToLeft) refresh()
  }

  override fun onDetachedFromWindow() {
    if (fading) {
      animate().cancel()
      fading = false
      refresh()
    }
    super.onDetachedFromWindow()
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean = interactive && super.dispatchTouchEvent(event)
}

class HybridNativeSheetFollower private constructor(
  private val view: SheetFollowerLayout,
  override val nativeState: ViewState,
) : HybridNativeSheetFollowerSpec(), NativeView, ViewOperations by nativeState {
  override var sheet: HybridNativePersistentSheetSpec? = null
    set(value) {
      field = value
      view.sheet = (value as? HybridNativePersistentSheet)?.panel
    }
  override var effect: SheetFollowerEffect = SheetFollowerEffect.RIDE
    set(value) {
      field = value
      view.effect = value
    }
  override var maxOpacity: Double = 1.0
    set(value) {
      field = value
      view.maxOpacity = if (value.isFinite()) value.toFloat().coerceIn(0f, 1f) else 1f
    }
  override var mirrorForRightToLeft: Boolean = false
    set(value) {
      field = value
      view.mirrorForRightToLeft = value
    }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativeSheetFollowerSpec.Companion {
    override fun constructor(): HybridNativeSheetFollower {
      val view = SheetFollowerLayout(AndroidHost.context)
      return HybridNativeSheetFollower(view, ViewState(view))
    }
  }
}
