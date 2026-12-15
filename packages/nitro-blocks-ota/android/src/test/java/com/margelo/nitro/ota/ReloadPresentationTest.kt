package com.margelo.nitro.ota

import android.graphics.Bitmap
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.View
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import java.time.Duration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.LooperMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@LooperMode(LooperMode.Mode.PAUSED)
class ReloadPresentationTest {
  @Test fun confirmsOnlyAfterAnActualFrame() {
    val window = Window()
    Settings.Global.putFloat(window.decor.context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
    window.attempt.bundleSelected()
    window.looper.idle()
    assertEquals(0, window.presented)
    assertFalse(window.bitmap.isRecycled)

    window.drawFrame()

    assertEquals(1, window.presented)
    assertTrue(window.bitmap.isRecycled)
    assertEquals(listOf(true), window.closed)
  }

  @Test fun destroysOriginatingActivityBeforeItsFirstFrame() {
    val window = Window()
    window.attempt.bundleSelected()
    window.looper.idle()
    window.owner.lifecycle.handleLifecycleEvent(Lifecycle.Event.ON_DESTROY)

    assertTrue(window.bitmap.isRecycled)
    window.drawFrame()
    assertEquals(listOf(true), window.closed)
    assertEquals(0, window.presented)
  }

  @Test fun dropsCoverWhenSelectedRuntimeNeverDraws() {
    val window = Window()
    window.attempt.bundleSelected()
    window.looper.idleFor(Duration.ofSeconds(10))

    assertTrue(window.bitmap.isRecycled)
    window.drawFrame()
    assertEquals(listOf(true), window.closed)
    assertEquals(0, window.presented)
  }

  @Test fun rejectsLateCaptureAfterWindowDetachesBeforeSelection() {
    val window = Window()
    window.attempt.onViewDetachedFromWindow(window.decor)
    val lateBitmap = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)

    assertFalse(window.attempt.showSnapshot(lateBitmap))
    assertTrue(lateBitmap.isRecycled)
    assertTrue(window.bitmap.isRecycled)
    window.drawFrame()
    assertEquals(listOf(false), window.closed)
    assertEquals(0, window.presented)
  }

  private class Window {
    val looper = shadowOf(Looper.getMainLooper())
    val owner = Owner()
    // The test drives pre-draw explicitly so the window can stay attached without ever drawing.
    val decor = object : View(RuntimeEnvironment.getApplication()) {
      override fun isAttachedToWindow() = true
    }
    val bitmap = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
    val closed = mutableListOf<Boolean>()
    var presented = 0
    val attempt = ReloadPresentation(decor, owner.lifecycle, Handler(Looper.getMainLooper()),
      { presented++ }, { closed.add(it) })

    init {
      owner.lifecycle.handleLifecycleEvent(Lifecycle.Event.ON_CREATE)
      attempt.start()
      assertTrue(attempt.showSnapshot(bitmap))
    }

    fun drawFrame() {
      decor.viewTreeObserver.dispatchOnPreDraw()
      looper.idleFor(Duration.ofSeconds(10))
    }
  }

  private class Owner : LifecycleOwner {
    override val lifecycle = LifecycleRegistry(this)
  }
}
