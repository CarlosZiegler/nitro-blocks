package com.margelo.nitro.uikit

import android.app.AlertDialog
import android.content.Context
import android.content.DialogInterface
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TimePicker
import com.google.android.material.R
import com.google.android.material.timepicker.MaterialTimePicker
import com.google.android.material.timepicker.TimeFormat
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import java.time.LocalTime

/**
 * The time control. `field` presents a JavaScript-owned draft (`open`, `onOpen`, `onConfirm`,
 * `onCancel`); `compact` presents by itself and reports the confirmed time through `onTime`;
 * `wheels` and `inline` are embedded and report every change through `onTime`.
 */
class HybridNativeTimePicker private constructor(
  private val container: FrameLayout,
  private val trigger: PresentationButton,
  override val nativeState: ViewState,
) : HybridNativeTimePickerSpec(), NativeView, ViewOperations by nativeState {
  override var variant = "field"
  override var open = false
  override var disabled = false
  override var label = ""
  override var hint: String? = null
  override var displayValue = ""
  override var textColor: Double? = null
  override var tintColor: Double? = null
  override var fontSize = 17.0
  override var fontAsset: String? = null
  override var fontWeight: String? = null
  override var onIntrinsicSizeChange: Callback<() -> Unit>? = null
  override var time: String? = null
  override var minimum: String? = null
  override var maximum: String? = null
  override var minuteInterval = 1.0
  override var seconds = false
  override var hourCycle = "h23"
  override var locale = ""
  override var inputMode = "dial"
  override var confirmLabel = ""
  override var cancelLabel = ""
  override var hourLabel = ""
  override var minuteLabel = ""
  override var secondLabel = ""
  override var dark = false
  override var animatePresentation = true
  override var onOpen: Callback<() -> Unit>? = null
  override var onCancel: Callback<() -> Unit>? = null
  override var onTime: Callback<(time: String) -> Unit>? = null
  override var onConfirm: Callback<(time: String) -> Unit>? = null

  /** One presented picker; `settled` silences its callbacks once it was answered or closed by us. */
  private class Presentation {
    var settled = false
    var material: MaterialTimePicker? = null
    var dialog: AlertDialog? = null
    var wheels: TimeWheelsView? = null
    var confirmButton: View? = null
  }

  private var presentation: Presentation? = null
  private var content: View? = null
  private var contentKey = ""
  private var embeddedWheels: TimeWheelsView? = null
  private var embeddedClock: TimePicker? = null
  private var writing = false
  /** A `field` picker closed by the person stays closed until JavaScript sets `open` back to false. */
  private var awaitingClose = false

  init {
    nativeState.bind(this)
    trigger.contentSizeChanged = { runCatching { onIntrinsicSizeChange?.callSync() } }
    trigger.sizeChanged = nativeState.layoutNode::markDirty
    trigger.gravity = Gravity.CENTER_VERTICAL or Gravity.START
    trigger.isAllCaps = false
    // The renderer styles the container; the button's own platform background would show inside it.
    trigger.background = null
    trigger.setOnClickListener {
      if (disabled) return@setOnClickListener
      if (variant == "compact") present() else runCatching { onOpen?.callSync() }
    }
    container.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(view: View) { view.post(::updatePresentation) }
      override fun onViewDetachedFromWindow(view: View) { dismiss() }
    })
  }

  private val presents: Boolean get() = variant == "field" || variant == "compact"
  private val twelveHour: Boolean get() = hourCycle == "h12" || hourCycle == "h11"
  private val interval: Int get() = minuteInterval.toInt().coerceIn(1, 30)

  override fun afterUpdate() {
    nativeState.afterUpdate()
    updateContent()
    trigger.updateTitle(displayValue, fontSize, textColor, fontAsset, fontWeight)
    trigger.contentDescription = listOfNotNull(label, displayValue, hint).filter { it.isNotEmpty() }.joinToString(", ")
    trigger.isEnabled = !disabled
    embeddedWheels?.let { configureWheels(it) }
    embeddedClock?.let(::applyClock)
    presentation?.wheels?.let { wheels ->
      configureWheels(wheels)
      if (variant == "field") timeSeconds(time)?.let(wheels::setTime)
    }
    presentation?.confirmButton?.isEnabled = !disabled
    container.post(::updatePresentation)
  }

  // Embedded content

  private fun updateContent() {
    val usesWheels = variant == "wheels" || (variant == "inline" && seconds)
    val key = when (variant) {
      "wheels", "inline" -> if (usesWheels) "wheels|$dark" else "inline|$dark|$twelveHour"
      else -> "trigger"
    }
    if (key == contentKey) return
    contentKey = key
    dismiss()
    val next: View = when {
      usesWheels -> TimeWheelsView(themed()).also { wheels ->
        wheels.changed = { reportWheels(wheels) }
        embeddedWheels = wheels
        embeddedClock = null
      }
      variant == "inline" -> TimePicker(themed(), null, android.R.attr.timePickerStyle).also { clock ->
        clock.setIs24HourView(!twelveHour)
        clock.setOnTimeChangedListener { _, hour, minute -> if (!writing) reportClock(hour, minute) }
        embeddedClock = clock
        embeddedWheels = null
      }
      else -> {
        embeddedWheels = null
        embeddedClock = null
        trigger
      }
    }
    content?.let(container::removeView)
    (next.parent as? ViewGroup)?.removeView(next)
    container.addView(next, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT, Gravity.CENTER))
    content = next
    nativeState.layoutNode.markDirty()
  }

  private fun themed(): Context =
    ContextThemeWrapper(AndroidHost.context, if (dark) android.R.style.Theme_DeviceDefault else android.R.style.Theme_DeviceDefault_Light)

  private fun configureWheels(wheels: TimeWheelsView) {
    wheels.configure(
      twelveHour, seconds, interval, locale, hourLabel, minuteLabel, secondLabel,
      textColor?.rgbaToArgb(), !disabled,
    )
    if (wheels === embeddedWheels) timeSeconds(time)?.let(wheels::setTime)
  }

  private fun applyClock(clock: TimePicker) {
    clock.isEnabled = !disabled
    clock.contentDescription = label
    val value = timeSeconds(time) ?: return
    writing = true
    try {
      if (clock.hour != value / 3600) clock.hour = value / 3600
      if (clock.minute != value / 60 % 60) clock.minute = value / 60 % 60
    } finally {
      writing = false
    }
  }

  private fun clamp(value: Int): Int {
    val lower = timeSeconds(minimum)
    val upper = timeSeconds(maximum)
    if (lower != null && upper != null && lower > upper) return value
    var result = value
    if (lower != null && result < lower) result = lower
    if (upper != null && result > upper) result = upper
    return result
  }

  private fun reportWheels(wheels: TimeWheelsView) {
    if (disabled) return
    val value = wheels.time()
    val clamped = clamp(value)
    if (clamped != value) wheels.setTime(clamped)
    runCatching { onTime?.callSync(timeString(clamped)) }
  }

  private fun reportClock(hour: Int, minute: Int) {
    if (disabled) return
    val proposed = hour * 3600 + minute * 60
    val value = clamp(snapMinutes(proposed, interval, wrap = minimum == null && maximum == null))
    if (value != proposed) embeddedClock?.let { clock ->
      writing = true
      try {
        clock.hour = value / 3600
        clock.minute = value / 60 % 60
      } finally {
        writing = false
      }
    }
    runCatching { onTime?.callSync(timeString(value)) }
  }

  // Presentation

  private fun updatePresentation() {
    if (!presents || !container.isAttachedToWindow) {
      dismiss()
      return
    }
    if (variant != "field") return
    if (!open || timeSeconds(time) == null) {
      awaitingClose = false
      val wasPresented = presentation != null
      dismiss()
      if (wasPresented) trigger.requestFocus()
      return
    }
    if (presentation == null && !awaitingClose) present()
  }

  private fun present() {
    if (presentation != null) return
    val activity = AndroidHost.activity
    if (activity.isFinishing || activity.isDestroyed) return
    val initial = timeSeconds(time) ?: LocalTime.now().toSecondOfDay()
    val current = Presentation()
    if (seconds) presentWheels(current, initial) else presentMaterial(current, initial)
  }

  private fun presentMaterial(current: Presentation, initial: Int) {
    val manager = AndroidHost.activity.supportFragmentManager
    if (manager.isStateSaved || manager.isDestroyed) return
    val draft = variant == "field"
    val picker = MaterialTimePicker.Builder()
      .setTimeFormat(if (twelveHour) TimeFormat.CLOCK_12H else TimeFormat.CLOCK_24H)
      .setHour(initial / 3600)
      .setMinute(initial / 60 % 60)
      .setInputMode(if (inputMode == "keyboard") MaterialTimePicker.INPUT_MODE_KEYBOARD else MaterialTimePicker.INPUT_MODE_CLOCK)
      .setTitleText(label)
      .setPositiveButtonText(confirmLabel)
      .setNegativeButtonText(cancelLabel)
      .build()
    current.material = picker
    val selectedTime = { timeString(picker.hour * 3600 + picker.minute * 60) }
    if (!draft) {
      picker.addOnPositiveButtonClickListener {
        if (disabled || current.settled) return@addOnPositiveButtonClickListener
        current.settled = true
        runCatching { onTime?.callSync(selectedTime()) }
      }
    }
    val cancelled = {
      if (!current.settled) {
        current.settled = true
        if (draft) runCatching { onCancel?.callSync() }
      }
    }
    picker.addOnNegativeButtonClickListener { cancelled() }
    picker.addOnCancelListener { cancelled() }
    picker.addOnDismissListener {
      cancelled()
      finish(current)
    }
    presentation = current
    picker.showNow(manager, "nitro-sdk-time-picker-" + System.identityHashCode(this))
    current.confirmButton = picker.requireView().findViewById<View>(R.id.material_timepicker_ok_button).apply {
      isEnabled = !disabled
      if (draft) {
        // Material's default click auto-dismisses. A field closes when JS accepts and clears open.
        setOnClickListener {
          if (!disabled && !current.settled) runCatching { onConfirm?.callSync(selectedTime()) }
        }
      }
    }
    if (!animatePresentation) picker.dialog?.window?.setWindowAnimations(0)
  }

  private fun presentWheels(current: Presentation, initial: Int) {
    val draft = variant == "field"
    val theme = if (dark) android.R.style.Theme_Material_Dialog_Alert else android.R.style.Theme_Material_Light_Dialog_Alert
    val builder = AlertDialog.Builder(AndroidHost.activity, theme)
    val wheels = TimeWheelsView(builder.context)
    configureWheels(wheels)
    wheels.setTime(initial)
    if (draft) wheels.changed = { if (!current.settled) reportWheels(wheels) }
    val dialog = builder
      .setTitle(label)
      .setView(wheels)
      .setPositiveButton(confirmLabel, null)
      .setNegativeButton(cancelLabel, null)
      .create()
    current.dialog = dialog
    current.wheels = wheels
    val cancelled = {
      if (!current.settled) {
        current.settled = true
        if (draft) runCatching { onCancel?.callSync() }
      }
    }
    dialog.setOnCancelListener { cancelled() }
    dialog.setOnDismissListener { finish(current) }
    presentation = current
    dialog.show()
    styleDialogButtons(dialog, dark)
    if (!animatePresentation) dialog.window?.setWindowAnimations(0)
    dialog.getButton(DialogInterface.BUTTON_NEGATIVE).setOnClickListener {
      cancelled()
      if (!draft) dialog.dismiss()
    }
    current.confirmButton = dialog.getButton(DialogInterface.BUTTON_POSITIVE).apply {
      isEnabled = !disabled
      setOnClickListener {
        if (disabled || current.settled) return@setOnClickListener
        val value = timeString(clamp(wheels.time()))
        if (draft) {
          runCatching { onConfirm?.callSync(value) }
        } else {
          current.settled = true
          runCatching { onTime?.callSync(value) }
          dialog.dismiss()
        }
      }
    }
  }

  private fun finish(current: Presentation) {
    current.settled = true
    if (presentation === current) {
      presentation = null
      awaitingClose = variant == "field"
      trigger.requestFocus()
    }
  }

  /** Closes the presented picker without callbacks. */
  private fun dismiss() {
    val current = presentation ?: return
    presentation = null
    current.settled = true
    current.material?.dismissAllowingStateLoss()
    current.dialog?.dismiss()
  }

  companion object : HybridNativeTimePickerSpec.Companion {
    override fun constructor(): HybridNativeTimePicker {
      val context = AndroidHost.context
      val container = FrameLayout(context)
      val button = PresentationButton(context)
      return HybridNativeTimePicker(container, button, ViewState(container, selectionMeasure(container)))
    }
  }
}
