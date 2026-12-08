package com.margelo.nitro.app.examplesupport

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import android.os.Looper
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import android.view.inspector.WindowInspector
import android.widget.Button
import android.widget.DatePicker
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.ListView
import android.widget.TextView
import android.widget.ScrollView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.Frame
import com.margelo.nitro.renderer.ViewState
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Launch arguments arrive as string extras of the launching intent:
 * `adb shell am start -n <package>/<activity> --es exampleRoute chart-bench --es exampleBench all`.
 */
class HybridExampleSupport : HybridExampleSupportSpec() {
  private var walletAuthentication: CancellationSignal? = null

  override fun requestWalletBiometrics(reason: String, cancelLabel: String, onResult: Callback<(Boolean) -> Unit>) {
    cancelWalletBiometrics()
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
      runCatching { onResult.callSync(false) }
      return
    }
    val activity = AndroidHost.activity
    val executor = java.util.concurrent.Executor { action -> activity.runOnUiThread(action) }
    val signal = CancellationSignal()
    walletAuthentication = signal
    fun finish(matched: Boolean) {
      if (walletAuthentication !== signal) return
      walletAuthentication = null
      runCatching { onResult.callSync(matched) }
    }
    try {
      val prompt = BiometricPrompt.Builder(activity).setTitle(reason)
        .setNegativeButton(cancelLabel, executor) { _, _ -> finish(false) }
        .build()
      prompt.authenticate(signal, executor, object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) = finish(true)
        override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) = finish(false)
      })
    } catch (error: RuntimeException) {
      finish(false)
    }
  }

  override fun cancelWalletBiometrics() {
    val current = walletAuthentication
    walletAuthentication = null
    current?.cancel()
  }

  override fun activateAccessibilityElement(label: String): Boolean {
    val root = AndroidHost.activity.window.decorView
    val element = findLabeledView(root, label) ?: return false
    return element.performAccessibilityAction(AccessibilityNodeInfo.ACTION_CLICK, null)
  }

  /** A real native crash for the crash lab, reported by ApplicationExitInfo on the next launch. */
  override fun crashNatively(kind: String) {
    if (kind == "signal") {
      android.os.Process.sendSignal(android.os.Process.myPid(), 11)
      return
    }
    // Thrown on the main thread so the process dies like an unhandled app exception.
    Looper.getMainLooper().let { android.os.Handler(it).post { throw IllegalStateException("Crash lab: native crash") } }
  }

  override fun launchArgument(name: String): String? =
    runCatching { AndroidHost.activity.intent?.getStringExtra(name) }.getOrNull()

  override fun typeCharacter(character: String): Boolean = false
  override fun expandSheet(): Boolean = false
  override fun recordTourStatus(status: String) = Unit

  override fun scrollBy(points: Double, seconds: Double) = Unit

  override fun scrollToTop(seconds: Double) = Unit

  override fun scrollToFraction(fraction: Double, horizontal: Boolean) = Unit

  override fun scrollWithListener(label: String, fraction: Double): Boolean {
    val root = AndroidHost.activity.window.decorView
    val container = findLabeledView(root, label) as? ViewGroup ?: return false
    val scroll = container.getChildAt(0) as? ScrollView ?: return false
    val child = scroll.getChildAt(0) ?: return false
    val range = (child.height - scroll.height + scroll.paddingTop + scroll.paddingBottom).coerceAtLeast(0)
    var changed = false
    scroll.setOnScrollChangeListener { _, _, y, _, previousY -> changed = y != previousY }
    try {
      scroll.scrollTo(0, (range * fraction.coerceIn(0.0, 1.0)).toInt())
      return changed
    } finally {
      scroll.setOnScrollChangeListener(null)
    }
  }

  override fun scrollMaskEdgeAlphas(horizontal: Boolean): DoubleArray = doubleArrayOf()

  override fun pressAt(x: Double, y: Double): Boolean = false

  override fun directGlassCapsules(): Double = 0.0

  override fun postReduceTransparencyChange() = Unit

  override fun firstSiblingWidth(label: String): Double? = null

  override fun adjustStepper(label: String, increment: Boolean, accessibility: Boolean): Boolean = false

  override fun sampleGaugeArc(label: String, pauseAnimation: Boolean): GaugeArcSample? = null

  private fun autoSkeletonHost(label: String): ViewGroup? {
    val region = findLabeledView(AndroidHost.activity.window.decorView, label) as? ViewGroup
    return (0 until (region?.childCount ?: 0))
      .mapNotNull { region?.getChildAt(it) as? ViewGroup }
      .firstOrNull { it.javaClass.simpleName == "AutoSkeletonGroup" }
  }

  override fun configureAutoSkeletonFixture(label: String, fixture: String): Boolean {
    val content = autoSkeletonHost(label)?.getChildAt(0) as? ViewGroup ?: return false
    val existing = content.getChildAt(content.childCount - 1) as? FrameLayout
    if (fixture == "late") {
      val text = existing?.getChildAt(0) as? TextView ?: return false
      text.text = "Late content"
      return true
    }
    val frame = FrameLayout(content.context)
    val density = content.resources.displayMetrics.density.toDouble()
    val width = if (fixture == "empty") 100 else 64
    frame.tag = ViewState(frame).apply {
      layoutFrame = Frame(16 / density, 16 / density, width / density, 64 / density)
    }
    frame.clipChildren = fixture != "unclipped"
    if (fixture == "rounded") {
      frame.background = GradientDrawable().apply {
        setColor(Color.WHITE)
        cornerRadius = 24f
      }
      frame.clipToOutline = true
    }
    if (fixture == "empty") {
      frame.addView(TextView(content.context).apply { textSize = 12f }, FrameLayout.LayoutParams(100, 56))
    } else {
      frame.addView(ImageView(content.context), FrameLayout.LayoutParams(88, 88).apply {
        leftMargin = -8
        topMargin = -8
      })
    }
    content.addView(frame)
    return true
  }

  override fun sampleAutoSkeleton(label: String): BooleanArray {
    val host = autoSkeletonHost(label) ?: return booleanArrayOf()
    if (host.width < 112 || host.height < 100) return booleanArrayOf()
    val bitmap = Bitmap.createBitmap(112, 112, Bitmap.Config.ARGB_8888)
    host.draw(Canvas(bitmap))
    fun visible(x: Int, y: Int) = Color.alpha(bitmap.getPixel(x, y)) != 0
    val hasBones = (16 until 80).any { y -> (16 until 100).any { x -> visible(x, y) } }
    return booleanArrayOf(hasBones, visible(48, 28), visible(17, 17), visible(85, 48), visible(48, 48))
      .also { bitmap.recycle() }
  }

  override fun sampleShimmerMarker(label: String, mark: Boolean): Boolean? = null

  override fun tapNativeView(label: String, horizontalFraction: Double): Boolean {
    if (Looper.myLooper() != Looper.getMainLooper() || horizontalFraction !in 0.0..1.0) return false
    val root = AndroidHost.activity.window.decorView
    val view = findLabeledView(root, label) ?: return false
    if (view.width <= 0 || view.height <= 0) return false
    val time = SystemClock.uptimeMillis()
    val x = (view.width * horizontalFraction).toFloat()
    val y = view.height / 2f
    fun dispatch(action: Int): Boolean {
      val event = MotionEvent.obtain(time, SystemClock.uptimeMillis(), action, x, y, 0)
      event.source = InputDevice.SOURCE_TOUCHSCREEN
      return try {
        view.dispatchTouchEvent(event)
      } finally {
        event.recycle()
      }
    }
    val down = dispatch(MotionEvent.ACTION_DOWN)
    return dispatch(MotionEvent.ACTION_UP) && down
  }

  override fun adjustAccessibilityElement(label: String, increment: Boolean): Boolean {
    val view = findLabeledView(AndroidHost.activity.window.decorView, label) ?: return false
    val action = if (increment) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
    return view.performAccessibilityAction(action, null)
  }

  override fun accessibilityActionNames(label: String, fixtureAction: String?): Array<String> = emptyArray()

  override fun accessibilityValueOf(label: String): String? {
    val view = findLabeledView(AndroidHost.activity.window.decorView, label) ?: return null
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) view.stateDescription?.toString() else null
  }

  override fun releaseHorizontalDrag(label: String, distance: Double, velocity: Double): Boolean {
    val view = findLabeledView(AndroidHost.activity.window.decorView, label) ?: return false
    if (view.width <= 0) return false
    val density = view.resources.displayMetrics.density
    val start = SystemClock.uptimeMillis()
    val y = view.height / 2f
    val startX = view.width / 2f
    // Twelve moves over a duration that gives the requested release speed.
    val pixels = (-distance * density).toFloat()
    val millis = if (velocity == 0.0) 400L else (kotlin.math.abs(distance / velocity)).toLong().coerceAtLeast(16L)
    fun send(action: Int, x: Float, time: Long) {
      val event = MotionEvent.obtain(start, time, action, x, y, 0)
      event.source = InputDevice.SOURCE_TOUCHSCREEN
      try { view.dispatchTouchEvent(event) } finally { event.recycle() }
    }
    send(MotionEvent.ACTION_DOWN, startX, start)
    for (step in 1..12) send(MotionEvent.ACTION_MOVE, startX + pixels * step / 12f, start + millis * step / 12)
    send(MotionEvent.ACTION_UP, startX + pixels, start + millis + 1)
    return true
  }

  private var touchDownTime = 0L

  override fun dispatchNativeTouch(label: String, phase: NativeTouchPhase, x: Double, y: Double): Boolean {
    val view = dialogView(label) ?: findLabeledView(AndroidHost.activity.window.decorView, label) ?: return false
    if (view.width <= 0 || view.height <= 0) return false
    val time = SystemClock.uptimeMillis()
    val action = when (phase) {
      NativeTouchPhase.DOWN -> MotionEvent.ACTION_DOWN
      NativeTouchPhase.MOVE -> MotionEvent.ACTION_MOVE
      NativeTouchPhase.UP -> MotionEvent.ACTION_UP
      NativeTouchPhase.CANCEL -> MotionEvent.ACTION_CANCEL
    }
    if (phase == NativeTouchPhase.DOWN) touchDownTime = time
    val event = MotionEvent.obtain(touchDownTime, time, action, (x * view.width).toFloat(), (y * view.height).toFloat(), 0)
    event.source = InputDevice.SOURCE_TOUCHSCREEN
    try {
      val handled = view.dispatchTouchEvent(event)
      return phase != NativeTouchPhase.DOWN || handled
    } finally {
      event.recycle()
    }
  }

  override fun nativeRangeSliderValues(label: String): DoubleArray {
    val view = findLabeledView(AndroidHost.activity.window.decorView, label) ?: return doubleArrayOf()
    // Material's RangeSlider: read the thumb values from the platform view itself.
    @Suppress("UNCHECKED_CAST")
    val values = runCatching { view.javaClass.getMethod("getValues").invoke(view) as List<Float> }.getOrNull()
    return values?.takeIf { it.size == 2 }?.map { it.toDouble() }?.toDoubleArray() ?: doubleArrayOf()
  }

  override fun hasNativeWindow(label: String): Boolean = dialogView(label) != null

  private fun dialogView(label: String): View? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
    val activityDecor = AndroidHost.activity.window.decorView
    return WindowInspector.getGlobalWindowViews().firstNotNullOfOrNull { root ->
      if (root !== activityDecor && root.isAttachedToWindow) findLabeledView(root, label, matchButtonText = true) else null
    }
  }

  override fun performAccessibilityEscape(): Boolean = false

  override fun presentedControllerName(): String? = null

  override fun spinDatePicker(field: String, value: Double): Boolean {
    val picker = presentedDatePicker() ?: return false
    val target = value.toInt()
    return when (field) {
      "year" -> selectCalendarYear(picker, target)
      "month" -> pageCalendarMonth(picker, target)
      "day" -> tapCalendarDay(picker, target)
      else -> false
    }
  }

  override fun presentedDatePickerText(): String? {
    val picker = presentedDatePicker() ?: return null
    val year = picker.findViewById<TextView>(systemId("date_picker_header_year"))?.text ?: return null
    val date = picker.findViewById<TextView>(systemId("date_picker_header_date"))?.text ?: return null
    return "$year $date"
  }

  override fun presentedDatePickerValue(): String? {
    val picker = presentedDatePicker() ?: return null
    return LocalDate.of(picker.year, picker.month + 1, picker.dayOfMonth).toString()
  }

  /** Taps the header year, then the year's row in the calendar's year list, as a finger would. */
  private fun selectCalendarYear(picker: DatePicker, year: Int): Boolean {
    val header = picker.findViewById<View>(systemId("date_picker_header_year")) ?: return false
    if (findYearList(picker)?.isShown != true) header.performClick()
    val list = findYearList(picker) ?: return false
    val adapter = list.adapter ?: return false
    val position = (0 until adapter.count).firstOrNull { adapter.getItem(it) == year } ?: return false
    val row = list.getChildAt(position - list.firstVisiblePosition) ?: adapter.getView(position, null, list)
    // AbsListView's tap handler ends in performItemClick; the year list then selects the year
    // through DatePicker's own listener and switches back to the month grid.
    return list.performItemClick(row, position, adapter.getItemId(position))
  }

  /**
   * Presses the previous or next arrow once toward `month` of the shown year. Paging selects no
   * day. Returns true only once the settled page shows `month`, so callers repeat until it does.
   */
  private fun pageCalendarMonth(picker: DatePicker, month: Int): Boolean {
    val shown = shownMonth(picker) ?: return false
    val steps = month - shown.second.monthValue
    if (steps == 0) return true
    picker.findViewById<View>(systemId(if (steps > 0) "next" else "prev"))?.performClick()
    return false
  }

  /** Sends a touch down/up to the day cell in the settled month page. */
  private fun tapCalendarDay(picker: DatePicker, day: Int): Boolean {
    val (page, _) = shownMonth(picker) ?: return false
    val node = page.accessibilityNodeProvider?.createAccessibilityNodeInfo(day) ?: return false
    if (!node.isEnabled) return false
    val bounds = android.graphics.Rect()
    @Suppress("DEPRECATION")
    node.getBoundsInParent(bounds)
    if (bounds.isEmpty) return false
    val time = SystemClock.uptimeMillis()
    for (action in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
      val event = MotionEvent.obtain(time, time, action, bounds.exactCenterX(), bounds.exactCenterY(), 0)
      event.source = InputDevice.SOURCE_TOUCHSCREEN
      try { page.dispatchTouchEvent(event) } finally { event.recycle() }
    }
    return true
  }

  /** The month page that sits fully in the calendar's pager, and the month it shows. */
  private fun shownMonth(picker: DatePicker): Pair<View, YearMonth>? {
    val pager = findById(picker, systemId("day_picker_view_pager")) as? ViewGroup ?: return null
    val page = (0 until pager.childCount).map(pager::getChildAt).firstOrNull { it.left == pager.scrollX } ?: return null
    val monthView = findById(page, systemId("month_view")) ?: page
    // The day cells are virtual accessibility nodes; day 1 describes its full date ("01 January 2027").
    val description = monthView.accessibilityNodeProvider?.createAccessibilityNodeInfo(1)?.contentDescription ?: return null
    val month = runCatching {
      YearMonth.from(DateTimeFormatter.ofPattern("dd MMMM yyyy", Locale.getDefault()).parse(description.toString()))
    }.getOrNull() ?: return null
    return monthView to month
  }

  private fun findYearList(view: View): ListView? {
    if (view is ListView) return view
    if (view is ViewGroup) {
      for (index in 0 until view.childCount) findYearList(view.getChildAt(index))?.let { return it }
    }
    return null
  }

  private fun findById(view: View, id: Int): View? {
    if (view.id == id) return view
    if (view is ViewGroup) {
      for (index in 0 until view.childCount) findById(view.getChildAt(index), id)?.let { return it }
    }
    return null
  }

  @android.annotation.SuppressLint("DiscouragedApi")
  private fun systemId(name: String): Int = android.content.res.Resources.getSystem().getIdentifier(name, "id", "android")

  private fun presentedDatePicker(): DatePicker? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
    val activityDecor = AndroidHost.activity.window.decorView
    return WindowInspector.getGlobalWindowViews().firstNotNullOfOrNull { root ->
      if (root !== activityDecor && root.isAttachedToWindow) findDatePicker(root) else null
    }
  }

  private fun findDatePicker(view: View): DatePicker? {
    if (view is DatePicker) return view
    if (view is ViewGroup) {
      for (index in 0 until view.childCount) {
        findDatePicker(view.getChildAt(index))?.let { return it }
      }
    }
    return null
  }

  override fun sampleEffect(effect: String): EffectSample? = null

  override fun postEffectApplicationVisibility(backgrounded: Boolean) = Unit

  private fun findLabeledView(view: View, label: String, matchButtonText: Boolean = false): View? {
    if (view.contentDescription?.toString() == label) return view
    if (matchButtonText && view is Button && view.text.toString() == label) return view
    if (view is ViewGroup) {
      for (index in 0 until view.childCount) {
        findLabeledView(view.getChildAt(index), label, matchButtonText)?.let { return it }
      }
    }
    return null
  }

  companion object : HybridExampleSupportSpec.Companion {
    override fun constructor(): HybridExampleSupport = HybridExampleSupport()
  }
}
