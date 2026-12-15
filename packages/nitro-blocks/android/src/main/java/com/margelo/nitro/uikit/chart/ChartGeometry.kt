package com.margelo.nitro.uikit

import android.graphics.Path
import android.graphics.RectF
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Builds Canvas paths from the unit-square data JavaScript sends (see `nitro-blocks/charts`).
 * Paths are rebuilt into caller-owned [Path] objects with `rewind()`, so a frame allocates nothing.
 */
internal object ChartGeometry {
  const val MOVE = 0f
  const val BAR_FIELDS = 7

  /** One series' path data, scaled to `width` x `height`. Moves start runs; every segment is a cubic. */
  fun linePath(out: Path, data: FloatArray, start: Int, end: Int, width: Float, height: Float) {
    out.rewind()
    var index = start
    while (index < end) {
      if (data[index] == MOVE) {
        if (index + 2 >= end) break
        out.moveTo(data[index + 1] * width, data[index + 2] * height)
        index += 3
      } else {
        if (index + 6 >= end) break
        out.cubicTo(
          data[index + 1] * width, data[index + 2] * height,
          data[index + 3] * width, data[index + 4] * height,
          data[index + 5] * width, data[index + 6] * height,
        )
        index += 7
      }
    }
  }

  /** The line closed down to `floor` (pixels) under each run, for the area fill. */
  fun areaPath(out: Path, data: FloatArray, start: Int, end: Int, floor: Float, width: Float, height: Float) {
    out.rewind()
    var index = start
    var open = false
    var startX = 0f
    var lastX = 0f
    while (index < end) {
      if (data[index] == MOVE) {
        if (index + 2 >= end) break
        if (open) {
          out.lineTo(lastX, floor)
          out.lineTo(startX, floor)
          out.close()
        }
        startX = data[index + 1] * width
        lastX = startX
        out.moveTo(startX, data[index + 2] * height)
        open = true
        index += 3
      } else {
        if (index + 6 >= end) break
        lastX = data[index + 5] * width
        out.cubicTo(
          data[index + 1] * width, data[index + 2] * height,
          data[index + 3] * width, data[index + 4] * height,
          lastX, data[index + 6] * height,
        )
        index += 7
      }
    }
    if (open) {
      out.lineTo(lastX, floor)
      out.lineTo(startX, floor)
      out.close()
    }
  }

  /** Whether two encoded paths have the same commands, so one can morph into the other. */
  fun compatible(a: DoubleArray, aStart: Int, aEnd: Int, b: DoubleArray, bStart: Int, bEnd: Int): Boolean {
    if (aEnd - aStart != bEnd - bStart) return false
    var i = aStart
    var j = bStart
    while (i < aEnd) {
      if (a[i] != b[j]) return false
      val step = if (a[i] == 0.0) 3 else 7
      i += step
      j += step
    }
    return true
  }

  /**
   * A bar as a rectangle with only the flagged ends rounded. `from` is the baseline side and `to`
   * the far end along the value axis; the radius is clamped to half the thickness and half the
   * length so a growing bar never folds over itself.
   */
  fun barPath(
    out: Path,
    rect: RectF,
    radii: FloatArray,
    cross0: Float,
    cross1: Float,
    from: Float,
    to: Float,
    radius: Float,
    corners: Int,
    vertical: Boolean,
  ) {
    out.rewind()
    val thickness = abs(cross1 - cross0)
    val length = abs(to - from)
    if (thickness <= 0f || length <= 0f) return
    val limit = min(thickness / 2f, length / 2f)
    val far = if (corners and 1 != 0) min(radius, limit) else 0f
    val near = if (corners and 2 != 0) min(radius, limit) else 0f
    val c0 = min(cross0, cross1)
    val c1 = max(cross0, cross1)
    val v0 = min(from, to)
    val v1 = max(from, to)
    // Which side of the rectangle is the far end: the side `to` lies on.
    val farAtHigh = to >= from
    val low = if (farAtHigh) near else far
    val high = if (farAtHigh) far else near
    if (vertical) {
      rect.set(c0, v0, c1, v1)
      // Top corners sit at the low value edge, bottom corners at the high one.
      setRadii(radii, topLeft = low, topRight = low, bottomRight = high, bottomLeft = high)
    } else {
      rect.set(v0, c0, v1, c1)
      // Left corners sit at the low value edge, right corners at the high one.
      setRadii(radii, topLeft = low, topRight = high, bottomRight = high, bottomLeft = low)
    }
    out.addRoundRect(rect, radii, Path.Direction.CW)
  }

  private fun setRadii(radii: FloatArray, topLeft: Float, topRight: Float, bottomRight: Float, bottomLeft: Float) {
    radii[0] = topLeft
    radii[1] = topLeft
    radii[2] = topRight
    radii[3] = topRight
    radii[4] = bottomRight
    radii[5] = bottomRight
    radii[6] = bottomLeft
    radii[7] = bottomLeft
  }

  /** The share of a full turn the ring covers, kept in a drawable range. */
  fun ringTurn(sweep: Double): Double = sweep.coerceIn(0.05, 1.0)

  /** Start angle of the ring in degrees, Canvas convention (0 = 3 o'clock, clockwise). */
  fun ringStartDegrees(sweep: Double): Float {
    val turn = ringTurn(sweep)
    return if (turn >= 1.0) -90f else (-90.0 - 180.0 * turn).toFloat()
  }

  /** Nearest index in ascending positions, ties to the left. -1 when empty. */
  fun nearest(positions: DoubleArray, x: Double): Int {
    if (positions.isEmpty() || !x.isFinite()) return -1
    var low = 0
    var high = positions.size - 1
    while (low < high) {
      val middle = (low + high) / 2
      if (positions[middle] < x) low = middle + 1 else high = middle
    }
    if (low > 0 && x - positions[low - 1] <= positions[low] - x) return low - 1
    return low
  }

  // A damped spring matching the iOS bar growth (mass 1, stiffness 240, damping 22): a slight
  // overshoot that settles in about 0.6 s.
  private const val STIFFNESS = 240.0
  private const val DAMPING = 22.0
  private val omega = sqrt(STIFFNESS)
  private val zeta = DAMPING / (2.0 * omega)
  private val dampedOmega = omega * sqrt(1.0 - zeta * zeta)

  /** Seconds until the spring stays within 0.1 % of its target. */
  val springSettleSeconds: Double = 6.9 / (zeta * omega)

  /** Spring progress after `seconds`, 0 at the start and 1 at rest. */
  fun spring(seconds: Double): Float {
    if (seconds <= 0.0) return 0f
    if (seconds >= springSettleSeconds) return 1f
    val envelope = exp(-zeta * omega * seconds)
    val value = 1.0 - envelope * (cos(dampedOmega * seconds) + (zeta * omega / dampedOmega) * sin(dampedOmega * seconds))
    return value.toFloat()
  }
}
