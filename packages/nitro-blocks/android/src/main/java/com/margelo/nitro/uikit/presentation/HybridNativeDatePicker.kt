package com.margelo.nitro.uikit

import android.app.DatePickerDialog
import android.content.DialogInterface
import android.view.Gravity
import android.view.View
import android.widget.DatePicker
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import java.time.LocalDate
import java.time.ZoneId

class HybridNativeDatePicker private constructor(
  private val trigger: PresentationButton,
  override val nativeState: ViewState,
) : HybridNativeDatePickerSpec(), NativeView, ViewOperations by nativeState {
  override var open = false
  override var disabled = false
  override var label = ""
  override var hint: String? = null
  override var displayValue = ""
  override var textColor: Double? = null
  override var fontSize = 17.0
  override var fontAsset: String? = null
  override var fontWeight: String? = null
  override var onIntrinsicSizeChange: Callback<() -> Unit>? = null
  override var draftDate: String? = null
  override var minimum: String? = null
  override var maximum: String? = null
  override var confirmLabel = ""
  override var cancelLabel = ""
  override var dark = false
  override var animatePresentation = true
  override var onOpen: Callback<() -> Unit>? = null
  override var onCancel: Callback<() -> Unit>? = null
  override var onDate: Callback<(String) -> Unit>? = null
  override var onConfirm: Callback<(String) -> Unit>? = null

  private var dialog: DatePickerDialog? = null
  private var writingDate = false
  private var defaultMinimum = 0L
  private var defaultMaximum = 0L

  init {
    nativeState.bind(this)
    trigger.contentSizeChanged = { runCatching { onIntrinsicSizeChange?.callSync() } }
    trigger.gravity = Gravity.CENTER_VERTICAL or Gravity.START
    trigger.isAllCaps = false
    trigger.setOnClickListener { if (!disabled) runCatching { onOpen?.callSync() } }
    trigger.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(view: View) { view.post(::updatePresentation) }
      override fun onViewDetachedFromWindow(view: View) { dismiss() }
    })
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    trigger.updateTitle(displayValue, fontSize, textColor, fontAsset, fontWeight)
    trigger.contentDescription = listOfNotNull(label, displayValue, hint).joinToString(", ")
    trigger.isEnabled = !disabled
    trigger.post(::updatePresentation)
  }

  private fun updatePresentation() {
    val date = draftDate?.let(LocalDate::parse)
    if (!open || !trigger.isAttachedToWindow || date == null) {
      dismiss()
      return
    }
    val current = dialog
    if (current != null) {
      applyState(current.datePicker, date)
      current.getButton(DialogInterface.BUTTON_POSITIVE)?.isEnabled = !disabled && inBounds(date)
      return
    }
    val theme = if (dark) android.R.style.Theme_Material_Dialog_Alert else android.R.style.Theme_Material_Light_Dialog_Alert
    val chooser = DatePickerDialog(
      AndroidHost.activity, theme, null, date.year, date.monthValue - 1, date.dayOfMonth,
    )
    chooser.setTitle(label)
    chooser.setButton(DialogInterface.BUTTON_NEGATIVE, cancelLabel) { _, _ -> }
    chooser.setButton(DialogInterface.BUTTON_POSITIVE, confirmLabel) { _, _ -> }
    chooser.setOnCancelListener { runCatching { onCancel?.callSync() } }
    chooser.setOnDismissListener {
      if (dialog === chooser) dialog = null
      trigger.requestFocus()
    }
    defaultMinimum = chooser.datePicker.minDate
    defaultMaximum = chooser.datePicker.maxDate
    applyState(chooser.datePicker, date)
    chooser.datePicker.init(date.year, date.monthValue - 1, date.dayOfMonth) { _, year, month, day ->
      if (!writingDate && !disabled) {
        runCatching { onDate?.callSync(LocalDate.of(year, month + 1, day).toString()) }
      }
    }
    dialog = chooser
    chooser.show()
    styleDialogButtons(chooser, dark)
    if (!animatePresentation) chooser.window?.setWindowAnimations(0)
    chooser.getButton(DialogInterface.BUTTON_NEGATIVE).setOnClickListener { runCatching { onCancel?.callSync() } }
    chooser.getButton(DialogInterface.BUTTON_POSITIVE).apply {
      isEnabled = !disabled && inBounds(date)
      setOnClickListener {
        if (!disabled) {
          chooser.datePicker.clearFocus()
          runCatching { onConfirm?.callSync(readDate(chooser.datePicker).toString()) }
        }
      }
    }
  }

  private fun applyState(picker: DatePicker, date: LocalDate) {
    writingDate = true
    try {
      // Year, month, and day spinners move independently. Enforcing min/max on the
      // DatePicker's combined date snaps unrelated fields when the user only wanted to
      // change the year. Bounds are checked on confirm via inBounds(_:).
      if (picker.minDate != defaultMinimum) picker.minDate = defaultMinimum
      if (picker.maxDate != defaultMaximum) picker.maxDate = defaultMaximum
      if (readDate(picker) != date) picker.updateDate(date.year, date.monthValue - 1, date.dayOfMonth)
      picker.isEnabled = !disabled
    } finally {
      writingDate = false
    }
  }

  private fun inBounds(date: LocalDate): Boolean {
    val lower = minimum?.let(LocalDate::parse)
    val upper = maximum?.let(LocalDate::parse)
    if (lower != null && date.isBefore(lower)) return false
    if (upper != null && date.isAfter(upper)) return false
    return true
  }

  private fun readDate(picker: DatePicker): LocalDate =
    LocalDate.of(picker.year, picker.month + 1, picker.dayOfMonth)

  private fun dismiss() {
    val current = dialog
    dialog = null
    current?.dismiss()
  }

  companion object : HybridNativeDatePickerSpec.Companion {
    override fun constructor(): HybridNativeDatePicker {
      val button = PresentationButton(AndroidHost.context)
      return HybridNativeDatePicker(button, measuredPresentationButton(button))
    }
  }
}
