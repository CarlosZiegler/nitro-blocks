package com.margelo.nitro.uikit

import android.content.Context
import android.os.Build
import android.text.format.DateFormat
import android.view.Gravity
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.NumberPicker
import java.text.DateFormatSymbols
import java.util.Locale
import kotlin.math.roundToInt

/** Seconds since midnight from `HH:mm` or `HH:mm:ss`, or null. */
internal fun timeSeconds(value: String?): Int? {
  if (value.isNullOrEmpty()) return null
  val parts = value.split(':')
  if (parts.size < 2) return null
  val hour = parts[0].toIntOrNull() ?: return null
  val minute = parts[1].toIntOrNull() ?: return null
  val second = parts.getOrNull(2)?.toIntOrNull() ?: 0
  if (hour !in 0..23 || minute !in 0..59 || second !in 0..59) return null
  return hour * 3600 + minute * 60 + second
}

internal fun timeString(seconds: Int): String {
  val value = Math.floorMod(seconds, 86_400)
  return String.format(Locale.ROOT, "%02d:%02d:%02d", value / 3600, value / 60 % 60, value % 60)
}

/** Rounds the minute to the nearest multiple of `interval`, carrying into the hour; drops seconds. */
internal fun snapMinutes(seconds: Int, interval: Int, wrap: Boolean): Int {
  val step = interval.coerceIn(1, 30)
  val minutes = seconds / 60
  val snapped = (minutes.toFloat() / step).roundToInt() * step
  return (if (wrap) Math.floorMod(snapped, 24 * 60) else snapped) * 60
}

/** Hour, minute, optional second and (12-hour) AM/PM wheels built from `NumberPicker`s. */
internal class TimeWheelsView(context: Context) : LinearLayout(context) {
  private val hour = wheel()
  private val minute = wheel()
  private val second = wheel()
  private val meridiem = wheel()
  private var twelveHour = false
  private var showsSeconds = false
  private var interval = 1
  private var configuration = ""
  private var writing = false
  var changed: (() -> Unit)? = null

  init {
    orientation = HORIZONTAL
    gravity = Gravity.CENTER
    // Times read left to right in every locale, like the system pickers.
    layoutDirection = LAYOUT_DIRECTION_LTR
    minimumHeight = (216 * resources.displayMetrics.density).roundToInt()
    for (picker in arrayOf(hour, minute, second, meridiem)) {
      picker.setOnValueChangedListener { _, _, _ -> if (!writing) changed?.invoke() }
    }
  }

  private fun wheel() = NumberPicker(context).apply {
    descendantFocusability = ViewGroup.FOCUS_BLOCK_DESCENDANTS
    val margin = (6 * resources.displayMetrics.density).roundToInt()
    layoutParams = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply {
      leftMargin = margin
      rightMargin = margin
    }
  }

  fun configure(
    twelveHour: Boolean,
    seconds: Boolean,
    minuteInterval: Int,
    localeTag: String,
    hourLabel: String,
    minuteLabel: String,
    secondLabel: String,
    textColor: Int?,
    enabled: Boolean,
  ) {
    val step = minuteInterval.coerceIn(1, 30).takeIf { 60 % it == 0 } ?: 1
    val locale = if (localeTag.isEmpty()) Locale.getDefault() else Locale.forLanguageTag(localeTag)
    val key = "$twelveHour|$seconds|$step|${locale.toLanguageTag()}"
    if (key != configuration) {
      val time = if (configuration.isEmpty()) 0 else time()
      configuration = key
      this.twelveHour = twelveHour
      showsSeconds = seconds
      interval = step
      setValues(hour, if (twelveHour) Array(12) { format(locale, if (it == 0) 12 else it, false) } else Array(24) { format(locale, it, true) })
      setValues(minute, Array(60 / step) { format(locale, it * step, true) })
      setValues(second, Array(60) { format(locale, it, true) })
      setValues(meridiem, DateFormatSymbols(locale).amPmStrings)
      hour.wrapSelectorWheel = true
      minute.wrapSelectorWheel = true
      second.wrapSelectorWheel = true
      meridiem.wrapSelectorWheel = false
      removeAllViews()
      val pattern = DateFormat.getBestDateTimePattern(locale, "hma")
      val meridiemFirst = twelveHour && pattern.indexOf('a') in 0 until pattern.indexOf('h').coerceAtLeast(0)
      if (meridiemFirst) addView(meridiem)
      addView(hour)
      addView(minute)
      if (seconds) addView(second)
      if (twelveHour && !meridiemFirst) addView(meridiem)
      setTime(time)
    }
    hour.contentDescription = hourLabel
    minute.contentDescription = minuteLabel
    second.contentDescription = secondLabel
    for (picker in arrayOf(hour, minute, second, meridiem)) {
      picker.isEnabled = enabled
      if (textColor != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) picker.textColor = textColor
    }
  }

  private fun format(locale: Locale, value: Int, padded: Boolean): String =
    String.format(locale, if (padded) "%02d" else "%d", value)

  private fun setValues(picker: NumberPicker, values: Array<String>) {
    picker.displayedValues = null
    picker.minValue = 0
    picker.maxValue = values.size - 1
    picker.displayedValues = values
  }

  fun setTime(seconds: Int) {
    val value = Math.floorMod(seconds, 86_400)
    val hours = value / 3600
    writing = true
    try {
      if (twelveHour) {
        hour.value = hours % 12
        meridiem.value = if (hours >= 12) 1 else 0
      } else {
        hour.value = hours
      }
      minute.value = ((value / 60 % 60).toFloat() / interval).roundToInt().coerceAtMost(minute.maxValue)
      second.value = if (showsSeconds) value % 60 else 0
    } finally {
      writing = false
    }
  }

  fun time(): Int {
    val hours = if (twelveHour) hour.value % 12 + if (meridiem.value == 1) 12 else 0 else hour.value
    val seconds = if (showsSeconds) second.value else 0
    return hours * 3600 + minute.value * interval * 60 + seconds
  }
}
