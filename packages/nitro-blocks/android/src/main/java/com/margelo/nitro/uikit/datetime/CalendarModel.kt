package com.margelo.nitro.uikit

import android.content.res.Resources
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Build
import android.util.SparseIntArray
import androidx.core.graphics.ColorUtils
import java.text.NumberFormat
import java.time.LocalDate
import java.util.Locale
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

internal const val CALENDAR_NONE = Int.MIN_VALUE
internal const val CALENDAR_MONTHS = 0
internal const val CALENDAR_PAGED = 1
internal const val CALENDAR_WEEK = 2

/** `YYYY-MM-DD` to an epoch day, or [CALENDAR_NONE]. */
internal fun calendarDay(value: String?): Int {
  if (value.isNullOrEmpty()) return CALENDAR_NONE
  return runCatching { LocalDate.parse(value).toEpochDay().toInt() }.getOrDefault(CALENDAR_NONE)
}

internal fun calendarDate(day: Int): String = LocalDate.ofEpochDay(day.toLong()).toString()

/** 0 is Sunday; 1970-01-01 was a Thursday. */
internal fun calendarWeekday(day: Int): Int = Math.floorMod(day + 4, 7)

/** One month (`months`, `paged`) or one week (`week`), described in epoch days. */
internal class CalendarPage {
  var key = 0
  var firstDay = 0
  var dayCount = 0
  /** Blank cells before the first day in the first row. */
  var lead = 0
  var rows = 1
  var year = 1970
  var month = 1
  var title = ""
  /** Day-of-month numbers of a week page, which can span two months. */
  val weekNumbers = IntArray(7)

  var week = false

  fun dayOfMonth(index: Int): Int = if (week) weekNumbers[index] else index + 1

  val lastDay: Int get() = firstDay + dayCount - 1

  fun contains(day: Int): Boolean = day >= firstDay && day < firstDay + dayCount
}

/**
 * Everything one calendar draws with, shared by the pinned weekday row and every page so a prop
 * change or an animation frame needs no per-page state.
 */
internal class CalendarModel(resources: Resources) {
  val density = resources.displayMetrics.density
  var layout = CALENDAR_MONTHS
  var range = false
  var firstWeekday = 0
  var today = CALENDAR_NONE
  var minimum = CALENDAR_NONE
  var maximum = CALENDAR_NONE
  var disabledWeekdays = 0
  var selected = IntArray(0)
  var rangeStart = CALENDAR_NONE
  var rangeEnd = CALENDAR_NONE
  var rangeEndFirst = CALENDAR_NONE
  var rangeEndLast = CALENDAR_NONE

  val markIndex = SparseIntArray()
  var markFlags = IntArray(0)
  var markSubtitles: Array<String> = emptyArray()
  var markSubtitleColors = IntArray(0)
  var markDotCounts = IntArray(0)
  var markDotStarts = IntArray(0)
  var markDotColors = IntArray(0)
  var markAccessibility: Array<String> = emptyArray()

  var weekdaySymbols: Array<String> = emptyArray()
  var weekdayNames: Array<String> = emptyArray()
  var monthNames: Array<String> = emptyArray()
  var monthTitlePattern = "{month} {year}"
  var dayLabelPattern = "{weekday}, {day} {month} {year}"
  var todayLabel = ""
  var selectedLabel = ""
  var startLabel = ""
  var endLabel = ""
  var inRangeLabel = ""
  var unavailableLabel = ""

  var showsWeekdays = true
  var showsMonthTitles = true
  var showsSubtitles = false
  var fontSize = 17f
  var accent = 0xFF007AFF.toInt()
  var accentForeground = 0xFFFFFFFF.toInt()
  var rangeFill = 0x33007AFF
  var rangeForeground = 0xFF000000.toInt()
  var foreground = 0xFF000000.toInt()
  var muted = 0xFF8E8E93.toInt()
  var todayColor = 0xFF007AFF.toInt()
  var surface = 0xFFFFFFFF.toInt()
  var separator = 0x33000000

  var reducedMotion = false
  var rtl = false

  /** Band length in days from `rangeStart`, shared by every page while the range animates. */
  var bandProgress = 0f
  val circles = Array(CIRCLE_SLOTS) { CalendarCircle() }

  // Metrics in pixels.
  var scale = 1f
  var dayRow = 0f
  var weekdayRow = 0f
  var titleRow = 0f
  private var subtitleBand = 0f

  val numberPaint = textPaint()
  val strongNumberPaint = textPaint()
  val weekdayPaint = textPaint()
  val subtitlePaint = textPaint()
  val titlePaint = textPaint()
  val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  private var numberOffset = 0f
  private var weekdayOffset = 0f
  private var subtitleOffset = 0f
  private var titleOffset = 0f
  private val numberLabels = arrayOfNulls<String>(32)
  private var numberLocale: Locale? = null
  private val rect = RectF()
  private val path = Path()
  private val radii = FloatArray(8)

  init {
    updateMetrics(resources)
  }

  private fun textPaint() = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }

  /** Recomputes sizes from the font scale (clamped to 1…1.6 like Dynamic Type on iOS) and `fontSize`. */
  fun updateMetrics(resources: Resources): Boolean {
    val nextScale = resources.configuration.fontScale.coerceIn(1f, 1.6f)
    val d = density
    val previous = dayRow + weekdayRow + titleRow
    scale = nextScale
    subtitleBand = 14f * scale * d
    dayRow = 46f * scale * d + if (showsSubtitles) subtitleBand else 0f
    weekdayRow = 28f * scale * d
    titleRow = 44f * scale * d
    val semibold = semiboldTypeface
    numberPaint.typeface = Typeface.DEFAULT
    numberPaint.textSize = fontSize * scale * d
    strongNumberPaint.typeface = semibold
    strongNumberPaint.textSize = numberPaint.textSize
    weekdayPaint.textSize = 13f * scale * d
    subtitlePaint.textSize = 11f * scale * d
    titlePaint.typeface = semibold
    titlePaint.textSize = 20f * scale * d
    titlePaint.textAlign = Paint.Align.LEFT
    numberOffset = centerOffset(numberPaint)
    weekdayOffset = centerOffset(weekdayPaint)
    subtitleOffset = centerOffset(subtitlePaint)
    titleOffset = centerOffset(titlePaint)
    return previous != dayRow + weekdayRow + titleRow
  }

  private fun centerOffset(paint: Paint): Float {
    val metrics = paint.fontMetrics
    return -(metrics.ascent + metrics.descent) / 2f
  }

  fun circleDiameter(column: Float): Float = min(column, 46f * scale * density) - 4f * density

  /** Height of a page in pixels. */
  fun pageHeight(page: CalendarPage): Float = when (layout) {
    CALENDAR_WEEK -> (if (showsWeekdays) weekdayRow else 0f) + dayRow
    CALENDAR_PAGED -> (if (showsMonthTitles) titleRow else 0f) + (if (showsWeekdays) weekdayRow else 0f) + 6 * dayRow
    else -> (if (showsMonthTitles) titleRow else 0f) + page.rows * dayRow
  }

  fun gridTop(): Float {
    var top = 0f
    if (showsMonthTitles && layout != CALENDAR_WEEK) top += titleRow
    if (showsWeekdays && layout != CALENDAR_MONTHS) top += weekdayRow
    return top
  }

  // Day state

  fun markOf(day: Int): Int = markIndex.get(day, -1)

  fun isDisabled(day: Int): Boolean {
    if (minimum != CALENDAR_NONE && day < minimum) return true
    if (maximum != CALENDAR_NONE && day > maximum) return true
    if (disabledWeekdays and (1 shl calendarWeekday(day)) != 0) return true
    val mark = markOf(day)
    return mark >= 0 && mark < markFlags.size && markFlags[mark] and 1 != 0
  }

  fun isUnavailable(day: Int): Boolean {
    val mark = markOf(day)
    return mark >= 0 && mark < markFlags.size && markFlags[mark] and 2 != 0
  }

  fun isCircle(day: Int): Boolean =
    if (range) day == rangeStart || (day == rangeEnd && rangeStart != CALENDAR_NONE)
    else selected.binarySearch(day) >= 0

  val rangeComplete: Boolean get() = range && rangeStart != CALENDAR_NONE && rangeEnd != CALENDAR_NONE && rangeEnd > rangeStart

  fun isInRange(day: Int): Boolean = rangeComplete && day > rangeStart && day < rangeEnd

  fun circleOf(day: Int): CalendarCircle? {
    for (circle in circles) if (circle.day == day) return circle
    return null
  }

  fun numberLabel(value: Int): String {
    val locale = Locale.getDefault()
    if (locale != numberLocale) {
      numberLocale = locale
      numberLabels.fill(null)
    }
    return numberLabels[value] ?: NumberFormat.getIntegerInstance(locale).format(value).also { numberLabels[value] = it }
  }

  fun title(year: Int, month: Int): String =
    monthTitlePattern
      .replace("{month}", monthNames.getOrElse(month - 1) { month.toString() })
      .replace("{year}", year.toString())

  /** The spoken name of a day with its states. */
  fun dayLabel(day: Int): String {
    val date = LocalDate.ofEpochDay(day.toLong())
    val builder = StringBuilder(
      dayLabelPattern
        .replace("{weekday}", weekdayNames.getOrElse(calendarWeekday(day)) { "" })
        .replace("{day}", date.dayOfMonth.toString())
        .replace("{month}", monthNames.getOrElse(date.monthValue - 1) { date.monthValue.toString() })
        .replace("{year}", date.year.toString()),
    )
    fun append(text: String) {
      if (text.isNotEmpty()) builder.append(", ").append(text)
    }
    if (day == today) append(todayLabel)
    if (range) {
      when {
        day == rangeStart -> append(startLabel)
        day == rangeEnd && rangeStart != CALENDAR_NONE -> append(endLabel)
        isInRange(day) -> append(inRangeLabel)
      }
    } else if (isCircle(day)) {
      append(selectedLabel)
    }
    if (isUnavailable(day)) append(unavailableLabel)
    val mark = markOf(day)
    if (mark >= 0) markAccessibility.getOrNull(mark)?.let(::append)
    return builder.toString()
  }

  // Drawing

  fun drawWeekdays(canvas: Canvas, top: Float, width: Float) {
    val column = width / 7f
    weekdayPaint.color = muted
    val baseline = top + weekdayRow / 2f + weekdayOffset
    for (index in 0 until 7) {
      val weekday = (firstWeekday + index) % 7
      val symbol = weekdaySymbols.getOrNull(weekday) ?: continue
      val visual = if (rtl) 6 - index else index
      canvas.drawText(symbol, (visual + 0.5f) * column, baseline, weekdayPaint)
    }
  }

  fun drawTitle(canvas: Canvas, title: String, width: Float) {
    val column = width / 7f
    val inset = (column - circleDiameter(column)) / 2f
    titlePaint.color = foreground
    val baseline = titleRow / 2f + titleOffset
    if (rtl) {
      titlePaint.textAlign = Paint.Align.RIGHT
      canvas.drawText(title, width - inset, baseline, titlePaint)
    } else {
      titlePaint.textAlign = Paint.Align.LEFT
      canvas.drawText(title, inset, baseline, titlePaint)
    }
  }

  /** The circle, or with subtitles the stadium that also covers the subtitle line. */
  fun circleHeight(column: Float): Float = circleDiameter(column) + if (showsSubtitles) subtitleBand else 0f

  fun circleTop(rowTop: Float, column: Float): Float = rowTop + (dayRow - circleHeight(column)) / 2f

  fun drawBand(canvas: Canvas, page: CalendarPage, gridTop: Float, width: Float) {
    if (!rangeComplete) return
    val start = rangeStart
    val end = rangeEnd
    if (end < page.firstDay || start > page.lastDay) return
    val column = width / 7f
    val reach = start + min(bandProgress, (end - start).toFloat())
    fillPaint.color = rangeFill
    for (row in 0 until page.rows) {
      val firstIndex = max(0, row * 7 - page.lead)
      val lastIndex = min(page.dayCount - 1, row * 7 + 6 - page.lead)
      if (firstIndex > lastIndex) continue
      val a = max(start, page.firstDay + firstIndex)
      val b = min(end, page.firstDay + lastIndex)
      if (a > b) continue
      val columnA = (page.lead + a - page.firstDay) % 7
      val columnB = (page.lead + b - page.firstDay) % 7
      val left = if (a == start) (columnA + 0.5f) * column else columnA * column
      var right = if (b == end) (columnB + 0.5f) * column else (columnB + 1) * column
      var roundLeft = a != start
      var roundRight = b != end
      val progressX = (columnA + 0.5f) * column + (reach - a) * column
      if (progressX < right) {
        right = progressX
        roundRight = true
      }
      if (right <= left + 0.5f) continue
      val rowTop = gridTop + row * dayRow
      val top = circleTop(rowTop, column)
      val height = circleHeight(column)
      val bottom = top + height
      var l = left
      var r = right
      if (rtl) {
        l = width - right
        r = width - left
        val swap = roundLeft
        roundLeft = roundRight
        roundRight = swap
      }
      val radius = min(height / 2f, (r - l) / 2f)
      val leftRadius = if (roundLeft) radius else 0f
      val rightRadius = if (roundRight) radius else 0f
      radii[0] = leftRadius; radii[1] = leftRadius
      radii[2] = rightRadius; radii[3] = rightRadius
      radii[4] = rightRadius; radii[5] = rightRadius
      radii[6] = leftRadius; radii[7] = leftRadius
      rect.set(l, top, r, bottom)
      path.reset()
      path.addRoundRect(rect, radii, Path.Direction.CW)
      canvas.drawPath(path, fillPaint)
    }
  }

  /**
   * One day cell: the selection circle (animated through [circles]), the today ring, the number,
   * the subtitle, the dots, the strike for unavailable days and the keyboard focus ring.
   */
  fun drawDay(canvas: Canvas, day: Int, dayOfMonth: Int, centerX: Float, rowTop: Float, column: Float, focused: Boolean) {
    val diameter = circleDiameter(column)
    val top = circleTop(rowTop, column)
    val height = circleHeight(column)
    val selected = isCircle(day)
    val animation = circleOf(day)
    var circleAlpha = if (selected) 1f else 0f
    var circleScale = 1f
    if (animation != null) {
      circleAlpha = animation.alpha
      circleScale = animation.scale
    }
    if (circleAlpha > 0f) {
      val w = diameter * circleScale
      val h = (height - diameter) + diameter * circleScale
      val cy = top + height / 2f
      rect.set(centerX - w / 2f, cy - h / 2f, centerX + w / 2f, cy + h / 2f)
      fillPaint.color = withAlpha(accent, circleAlpha)
      canvas.drawRoundRect(rect, w / 2f, w / 2f, fillPaint)
    } else if (day == today) {
      val inset = 0.75f * density
      strokePaint.strokeWidth = 1.5f * density
      strokePaint.color = todayColor
      rect.set(centerX - diameter / 2f + inset, top + inset, centerX + diameter / 2f - inset, top + height - inset)
      canvas.drawRoundRect(rect, diameter / 2f, diameter / 2f, strokePaint)
    }

    val disabled = isDisabled(day)
    val unavailable = isUnavailable(day)
    val base = when {
      disabled -> withAlpha(muted, 0.45f)
      unavailable -> muted
      isOpenEndDimmed(day) -> muted
      range && isInRange(day) && day - rangeStart <= bandProgress -> rangeForeground
      day == today -> todayColor
      else -> foreground
    }
    val strong = circleAlpha > 0.5f || (day == today && !disabled)
    val paint = if (strong) strongNumberPaint else numberPaint
    paint.color = if (circleAlpha > 0f) ColorUtils.blendARGB(base, accentForeground, circleAlpha) else base
    val numberCenter = top + diameter / 2f
    val label = numberLabel(dayOfMonth)
    canvas.drawText(label, centerX, numberCenter + numberOffset, paint)
    if (unavailable) {
      val half = paint.measureText(label) / 2f + 2f * density
      strokePaint.strokeWidth = 1f * density
      strokePaint.color = paint.color
      canvas.drawLine(centerX - half, numberCenter, centerX + half, numberCenter, strokePaint)
    }

    val mark = markOf(day)
    var dotsY = numberCenter + paint.textSize * 0.5f + 4f * density
    if (mark >= 0) {
      val subtitle = markSubtitles.getOrNull(mark).orEmpty()
      if (subtitle.isNotEmpty()) {
        val subtitleCenter = top + diameter + subtitleBand / 2f - 3f * density
        val raw = markSubtitleColors.getOrElse(mark) { 0 }
        val color = if (raw == 0) muted else raw
        subtitlePaint.color = if (circleAlpha > 0f) ColorUtils.blendARGB(color, accentForeground, circleAlpha) else color
        canvas.drawText(subtitle, centerX, subtitleCenter + subtitleOffset, subtitlePaint)
        dotsY = subtitleCenter + subtitlePaint.textSize * 0.5f + 3f * density
      }
      val count = markDotCounts.getOrElse(mark) { 0 }
      if (count > 0) {
        val dot = 4f * density
        val gap = 3f * density
        val total = count * dot + (count - 1) * gap
        var x = centerX - total / 2f + dot / 2f
        val first = markDotStarts.getOrElse(mark) { 0 }
        for (index in 0 until count) {
          val raw = markDotColors.getOrElse(first + index) { accent }
          fillPaint.color = if (circleAlpha > 0f) ColorUtils.blendARGB(raw, accentForeground, circleAlpha) else raw
          canvas.drawCircle(x, dotsY, dot / 2f, fillPaint)
          x += dot + gap
        }
      }
    }

    if (focused) {
      val inset = -2f * density
      strokePaint.strokeWidth = 2f * density
      strokePaint.color = accent
      rect.set(centerX - diameter / 2f + inset, top + inset, centerX + diameter / 2f - inset, top + height - inset)
      canvas.drawRoundRect(rect, rect.width() / 2f, rect.width() / 2f, strokePaint)
    }
  }

  private fun isOpenEndDimmed(day: Int): Boolean {
    if (!range || rangeStart == CALENDAR_NONE || rangeEnd != CALENDAR_NONE || day <= rangeStart) return false
    return (rangeEndFirst != CALENDAR_NONE && day < rangeEndFirst) || (rangeEndLast != CALENDAR_NONE && day > rangeEndLast)
  }

  companion object {
    const val CIRCLE_SLOTS = 12

    val semiboldTypeface: Typeface =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) Typeface.create(Typeface.DEFAULT, 600, false)
      else Typeface.DEFAULT_BOLD

    fun withAlpha(color: Int, alpha: Float): Int =
      (color and 0x00FFFFFF) or ((alpha.coerceIn(0f, 1f) * (color ushr 24)).roundToInt() shl 24)
  }
}

/** One appearing or disappearing selection circle. */
internal class CalendarCircle {
  var day = CALENDAR_NONE
  var appearing = true
  var startedAt = 0L
  var scale = 1f
  var alpha = 1f
  val holder = androidx.dynamicanimation.animation.FloatValueHolder(1f)
  val spring = androidx.dynamicanimation.animation.SpringAnimation(holder).apply {
    spring = androidx.dynamicanimation.animation.SpringForce(1f)
    setMinimumVisibleChange(androidx.dynamicanimation.animation.DynamicAnimation.MIN_VISIBLE_CHANGE_SCALE)
  }
}
