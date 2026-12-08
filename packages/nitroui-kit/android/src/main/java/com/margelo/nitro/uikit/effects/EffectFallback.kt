package com.margelo.nitro.uikit

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.SweepGradient
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Canvas drawing for Android 12 and older, where AGSL is not available: the same shapes and
 * colors with simpler shading (a sweep gradient beam, a radial orb, plain rings, a gradient metal
 * sheen, a cell mosaic and dots without the merge). Shaders and rects are reused between frames.
 */
internal class EffectFallback {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val matrix = Matrix()
  private val rect = RectF()

  fun draw(canvas: Canvas, s: EffectFrame) {
    paint.reset()
    paint.isAntiAlias = true
    when (s.effect) {
      "borderBeam" -> beam(canvas, s)
      "orb" -> orb(canvas, s)
      "voiceGlow" -> glow(canvas, s)
      "voiceRing" -> ring(canvas, s)
      "liquidMetal" -> metal(canvas, s)
      "generation" -> mosaic(canvas, s)
      "gooey" -> gooey(canvas, s)
    }
  }

  private fun alpha(color: Int, factor: Double): Int =
    Color.argb((Color.alpha(color) * factor.coerceIn(0.0, 1.0)).toInt(), Color.red(color), Color.green(color), Color.blue(color))

  private fun beam(canvas: Canvas, s: EffectFrame) {
    val visible = s.stage.coerceIn(0.0, 1.0) * s.strength
    if (visible <= 0) return
    val inset = s.inset + s.line / 2
    rect.set(inset, inset, s.width - inset, s.height - inset)
    val length = s.extent.coerceIn(0.02, 0.9).toFloat()
    val head = s.colors[0]
    val sweep = SweepGradient(
      s.width / 2, s.height / 2,
      intArrayOf(Color.TRANSPARENT, alpha(s.colors[2], visible * 0.5), alpha(s.colors[1], visible), alpha(head, visible), Color.TRANSPARENT),
      floatArrayOf(0f, 1f - length, 1f - length / 3, 0.999f, 1f),
    )
    matrix.setRotate(((s.time * 90) % 360).toFloat() - 90f, s.width / 2, s.height / 2)
    sweep.setLocalMatrix(matrix)
    paint.shader = sweep
    paint.style = Paint.Style.STROKE
    val radius = min(s.radius, min(rect.width(), rect.height()) / 2)
    paint.strokeWidth = s.line * 4
    paint.alpha = 70
    canvas.drawRoundRect(rect, radius, radius, paint)
    paint.strokeWidth = s.line
    paint.alpha = 255
    canvas.drawRoundRect(rect, radius, radius, paint)
  }

  private fun orb(canvas: Canvas, s: EffectFrame) {
    val size = min(s.width, s.height)
    val think = s.stage.coerceIn(0.0, 1.0)
    val speak = (s.stage - 1).coerceIn(0.0, 1.0)
    val radius = (size / 2 * (0.78 + 0.015 * sin(s.time * 1.4) * (1 - think) + speak * 0.1 * s.level)).toFloat()
    val cx = s.width / 2
    val cy = s.height / 2
    val angle = s.time * (0.4 + think)
    val lx = cx + (cos(angle) * radius * 0.35).toFloat()
    val ly = cy + (sin(angle) * radius * 0.35).toFloat()
    paint.shader = RadialGradient(cx, cy, radius * 1.25f, intArrayOf(alpha(s.colors[1], 0.35 * s.strength), Color.TRANSPARENT), null, Shader.TileMode.CLAMP)
    canvas.drawCircle(cx, cy, radius * 1.25f, paint)
    paint.shader = RadialGradient(lx, ly, radius * 1.6f, intArrayOf(alpha(s.colors[2], s.strength), alpha(s.colors[0], s.strength), alpha(s.colors[1], s.strength)), floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
    canvas.drawCircle(cx, cy, radius, paint)
  }

  private fun glow(canvas: Canvas, s: EffectFrame) {
    val work = s.stage.coerceIn(0.0, 1.0)
    val reach = s.height * s.extent * ((0.08 + 0.92 * s.level) * (1 - work) + 0.3 * work)
    val top = (s.height - reach * 2.5).toFloat().coerceAtLeast(0f)
    val shift = (sin(s.time * 1.6) * s.width * 0.3 * work).toFloat()
    paint.shader = LinearGradient(shift, 0f, s.width + shift, 0f, intArrayOf(s.colors[0], s.colors[1], s.colors[2], s.colors[3]), null, Shader.TileMode.MIRROR)
    val fade = LinearGradient(0f, top, 0f, s.height, intArrayOf(Color.TRANSPARENT, Color.BLACK), null, Shader.TileMode.CLAMP)
    paint.shader = android.graphics.ComposeShader(paint.shader!!, fade, android.graphics.PorterDuff.Mode.DST_IN)
    paint.alpha = (255 * s.strength).toInt()
    canvas.drawRect(0f, top, s.width, s.height, paint)
  }

  private fun ring(canvas: Canvas, s: EffectFrame) {
    val size = min(s.width, s.height) / 2
    val listen = s.stage.coerceIn(0.0, 1.0)
    val ringBands = doubleArrayOf(s.band0, (s.band1 + s.band2) * 0.5, s.band3)
    paint.style = Paint.Style.STROKE
    for (index in 0 until 3) {
      val band = max(ringBands[index], s.level * 0.5) * listen
      val wobble = (0.012 + 0.12 * band) * sin(s.time * (1.1 + 0.3 * index) + index * 2.1)
      val radius = (size * (s.extent + index * 0.03 * (1 + band * 1.4) + wobble)).toFloat()
      paint.color = alpha(s.colors[index], s.strength * (1 - index * 0.22))
      paint.strokeWidth = s.line * (1 + band.toFloat())
      canvas.drawCircle(s.width / 2, s.height / 2, radius, paint)
    }
  }

  private fun metal(canvas: Canvas, s: EffectFrame) {
    val dark = s.dark
    val cDark = if (dark) Color.rgb(12, 14, 18) else Color.rgb(72, 76, 86)
    val cMid = if (dark) Color.rgb(74, 80, 94) else Color.rgb(186, 191, 202)
    val cBright = if (dark) Color.rgb(225, 232, 245) else Color.rgb(252, 253, 255)
    val span = max(s.width, s.height)
    val offset = ((s.time * 0.22 * span) % (span * 2)).toFloat()
    paint.shader = LinearGradient(
      offset, 0f, offset + span * 0.9f, span * 0.75f,
      intArrayOf(cDark, cBright, cDark, cMid, cBright, cDark),
      floatArrayOf(0f, 0.18f, 0.34f, 0.58f, 0.78f, 1f),
      Shader.TileMode.MIRROR,
    )
    paint.alpha = (255 * s.strength).toInt()
    val inset = s.inset
    rect.set(inset, inset, s.width - inset, s.height - inset)
    val radius = min(s.radius, min(rect.width(), rect.height()) / 2)
    if (s.stage >= 0.5) {
      paint.style = Paint.Style.STROKE
      paint.strokeWidth = s.line
      rect.inset(s.line / 2, s.line / 2)
    }
    canvas.drawRoundRect(rect, radius, radius, paint)
  }

  private fun mosaic(canvas: Canvas, s: EffectFrame) {
    val cell = max(s.extent.toFloat() * s.scale, 2f)
    val reveal = s.stage.coerceIn(0.0, 1.0) * 1.2
    val columns = (s.width / cell).toInt() + 1
    val rows = (s.height / cell).toInt() + 1
    val flicker = floor(s.time * 6)
    for (row in 0 until rows) {
      for (column in 0 until columns) {
        val h = hash(column.toDouble(), row.toDouble())
        val threshold = h * 0.55 + ((row + 0.5) * cell / s.height * 0.6 + (column + 0.5) * cell / s.width * 0.4) * 0.45
        val covered = 1 - smooth(threshold, threshold + 0.1, reveal)
        if (covered <= 0.01) continue
        val n = hash(column + flicker, row - flicker)
        paint.color = alpha(s.colors[(n * 4).toInt().coerceIn(0, 3)], covered * s.strength)
        canvas.drawRect(column * cell, row * cell, (column + 1) * cell, (row + 1) * cell, paint)
      }
    }
  }

  private fun gooey(canvas: Canvas, s: EffectFrame) {
    val cy = s.height / 2
    if (s.stage >= 0.5) {
      val size = min(s.width, s.height)
      for (index in 0 until 3) {
        val phase = s.time * (1.6 + index * 0.45) + index * 2.094
        val orbit = size * 0.2 * (0.55 + 0.45 * sin(s.time * 0.9 + index))
        paint.color = alpha(s.colors[index], s.strength)
        canvas.drawCircle((s.width / 2 + cos(phase) * orbit).toFloat(), (cy + sin(phase * 1.3) * orbit).toFloat(), size * (0.15f - index * 0.02f), paint)
      }
      return
    }
    val dot = max(s.extent.toFloat() * s.scale, 2f)
    val gap = dot * 2.2f
    val count = s.count.toInt().coerceIn(1, 12)
    // Right to left, the first slot sits at the right.
    val direction = if (s.rtl) -1f else 1f
    val first = s.width / 2 - direction * (count - 1) * gap / 2
    paint.color = alpha(s.colors[1], s.strength)
    for (index in 0 until count) canvas.drawCircle(first + direction * index * gap, cy, dot / 2, paint)
    val start = first + direction * min(s.head, s.tail).toFloat() * gap
    val end = first + direction * max(s.head, s.tail).toFloat() * gap
    val left = min(start, end)
    val right = max(start, end)
    val r = dot * 0.62f
    paint.color = alpha(s.colors[0], s.strength)
    rect.set(left - r, cy - r, right + r, cy + r)
    canvas.drawRoundRect(rect, r, r, paint)
  }

  private fun hash(x: Double, y: Double): Double {
    var px = (x * 123.34) % 1.0
    var py = (y * 456.21) % 1.0
    if (px < 0) px += 1
    if (py < 0) py += 1
    val d = px * (px + 45.32) + py * (py + 45.32)
    px += d
    py += d
    val v = (px * py) % 1.0
    return if (v < 0) v + 1 else v
  }

  private fun smooth(edge0: Double, edge1: Double, x: Double): Double {
    val t = ((x - edge0) / (edge1 - edge0)).coerceIn(0.0, 1.0)
    return t * t * (3 - 2 * t)
  }
}

/** One frame's inputs, in pixels, shared by the AGSL path and the Canvas fallback. */
internal class EffectFrame {
  var effect = ""
  var width = 0f
  var height = 0f
  var scale = 1f
  var time = 0.0
  var strength = 1.0
  var extent = 0.0
  var radius = 0f
  var line = 1f
  var inset = 0f
  var level = 0.0
  var band0 = 0.0
  var band1 = 0.0
  var band2 = 0.0
  var band3 = 0.0
  var stage = 0.0
  var count = 1.0
  var head = 0.0
  var tail = 0.0
  var dark = false
  var rtl = false
  /** Four ARGB colors. */
  val colors = IntArray(4) { Color.WHITE }
}
