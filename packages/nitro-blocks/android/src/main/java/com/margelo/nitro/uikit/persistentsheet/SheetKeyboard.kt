package com.margelo.nitro.uikit

import android.view.View
import android.view.ViewTreeObserver
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.math.roundToInt

/**
 * Keeps a focused text field inside the sheet usable while the input method is up. When the
 * keyboard covers the bottom of the sheet's container and a text editor inside the sheet has
 * focus, the sheet moves to its top detent and the scroll container around the field gets bottom
 * padding equal to the overlap, so its last rows stay reachable. The padding is removed when the
 * keyboard hides, focus leaves the sheet or the sheet leaves the window.
 */
internal class SheetKeyboard(private val sheet: PersistentSheetLayout) {
  private var paddedScroll: View? = null
  private var padding = 0
  private val location = IntArray(2)
  private var observer: ViewTreeObserver? = null
  private val focusListener = ViewTreeObserver.OnGlobalFocusChangeListener { _, _ ->
    update(ViewCompat.getRootWindowInsets(sheet))
  }

  fun attach() {
    // The listener returns the insets untouched, so the sheet's children still receive them.
    ViewCompat.setOnApplyWindowInsetsListener(sheet) { _, insets ->
      update(insets)
      insets
    }
    observer = sheet.viewTreeObserver.also { it.addOnGlobalFocusChangeListener(focusListener) }
  }

  fun detach() {
    ViewCompat.setOnApplyWindowInsetsListener(sheet, null)
    observer?.takeIf { it.isAlive }?.removeOnGlobalFocusChangeListener(focusListener)
    observer = null
    removePadding()
  }

  private fun update(insets: WindowInsetsCompat?) {
    if (insets == null || !sheet.isAttachedToWindow) return
    val focused = sheet.findFocus()?.takeIf { it.onCheckIsTextEditor() }
    val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
    if (focused == null || keyboard == 0) {
      removePadding()
      return
    }
    // The container's bottom edge in the window, without the panel's own translation.
    sheet.getLocationInWindow(location)
    val bottom = location[1] - sheet.translationY + sheet.height
    val keyboardTop = sheet.rootView.height - keyboard
    val overlap = (bottom - keyboardTop).roundToInt()
    if (overlap <= 0) {
      removePadding()
      return
    }
    sheet.expandForKeyboard()
    applyPadding(overlap, enclosingVerticalScroll(focused, sheet) ?: firstVerticalScroll(sheet))
  }

  private fun applyPadding(amount: Int, scroll: View?) {
    if (paddedScroll !== scroll) removePadding()
    if (scroll == null) return
    val delta = amount - padding
    if (delta != 0) {
      scroll.setPadding(scroll.paddingLeft, scroll.paddingTop, scroll.paddingRight, scroll.paddingBottom + delta)
    }
    paddedScroll = scroll
    padding = amount
  }

  private fun removePadding() {
    paddedScroll?.let {
      it.setPadding(it.paddingLeft, it.paddingTop, it.paddingRight, it.paddingBottom - padding)
    }
    paddedScroll = null
    padding = 0
  }
}
