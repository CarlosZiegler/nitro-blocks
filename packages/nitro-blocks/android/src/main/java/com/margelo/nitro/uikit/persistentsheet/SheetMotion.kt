package com.margelo.nitro.uikit

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** Position and velocity of a [SheetSpring] at one instant. */
internal class SpringState(val position: Float, val velocity: Float)

/**
 * A damped spring toward a target height, solved in closed form so a long frame never makes it
 * unstable. Units are whatever the caller uses (the panel uses pixels); velocities are units per
 * second and positive grows the sheet.
 *
 * `response` is the perceptual period in seconds and `dampingRatio` 1 means no overshoot, matching
 * the `motion.spring` tokens.
 */
internal class SheetSpring(
  from: Float,
  val target: Float,
  private val velocity: Float,
  response: Float,
  dampingRatio: Float,
) {
  private val displacement = from - target
  private val angular = 2 * PI.toFloat() / max(response, 0.05f)
  private val ratio = max(dampingRatio, 0.05f)

  /** Position and velocity after `time` seconds. */
  fun state(time: Float): SpringState {
    val x0 = displacement
    val v0 = velocity
    val w = angular
    if (ratio < 0.999f) {
      val decay = ratio * w
      val damped = w * sqrt(1 - ratio * ratio)
      val b = (v0 + decay * x0) / damped
      val envelope = exp(-decay * time)
      val cosine = cos(damped * time)
      val sine = sin(damped * time)
      val x = envelope * (x0 * cosine + b * sine)
      val v = envelope * ((b * damped - decay * x0) * cosine - (decay * b + x0 * damped) * sine)
      return SpringState(target + x, v)
    }
    if (ratio <= 1.001f) {
      val b = v0 + w * x0
      val envelope = exp(-w * time)
      return SpringState(target + envelope * (x0 + b * time), envelope * (b - w * (x0 + b * time)))
    }
    val root = sqrt(ratio * ratio - 1)
    val r1 = -w * (ratio - root)
    val r2 = -w * (ratio + root)
    val c2 = (v0 - r1 * x0) / (r2 - r1)
    val c1 = x0 - c2
    val e1 = exp(r1 * time)
    val e2 = exp(r2 * time)
    return SpringState(target + c1 * e1 + c2 * e2, c1 * r1 * e1 + c2 * r2 * e2)
  }

  /** At rest within half a dp and 8 dp per second of the target. */
  fun isSettled(state: SpringState, density: Float): Boolean =
    abs(state.position - target) < 0.5f * density && abs(state.velocity) < 8 * density
}

/**
 * The resting heights and the rules that pick one when a drag ends. Heights and velocities are in
 * pixels; the thresholds are defined in dp and scaled by `density`.
 */
internal object SheetSnap {
  /** A release faster than this (dp per second) always moves to the next detent in its direction. */
  private const val SIGNIFICANT_VELOCITY = 400f
  /** How far ahead, in seconds of travel, a release is projected before picking the nearest detent. */
  private const val PROJECTION = 0.2f

  /**
   * Resolves fractions and points against the container. Heights stay strictly increasing (by at
   * least 1 dp) and within the container, whatever mix of units the caller chose.
   */
  fun heights(detents: List<PersistentSheetDetent>, container: Float, density: Float): FloatArray {
    if (container <= 0f) return FloatArray(0)
    var previous = 0f
    return FloatArray(detents.size) { index ->
      val detent = detents[index]
      val raw = if (detent.fraction > 0) detent.fraction.toFloat() * container else detent.points.toFloat() * density
      val height = min(container, max(raw, previous + density))
      previous = height
      height
    }
  }

  /**
   * The detent a release at `height` with `velocity` (positive grows the sheet) settles on: the
   * nearest to the projected height, but a fast release always moves at least one detent its way.
   */
  fun target(height: Float, velocity: Float, heights: FloatArray, density: Float): Int {
    if (heights.isEmpty()) return 0
    val half = 0.5f * density
    val significant = SIGNIFICANT_VELOCITY * density
    var best = nearest(height + velocity * PROJECTION, heights)
    if (velocity >= significant && heights[best] <= height + half) {
      best = heights.indexOfFirst { it > height + half }.takeIf { it >= 0 } ?: heights.lastIndex
    } else if (velocity <= -significant && heights[best] >= height - half) {
      best = heights.indexOfLast { it < height - half }.takeIf { it >= 0 } ?: 0
    }
    return best
  }

  private fun nearest(height: Float, heights: FloatArray): Int {
    var best = 0
    for (index in heights.indices) {
      if (abs(heights[index] - height) < abs(heights[best] - height)) best = index
    }
    return best
  }

  /** Past either end the sheet follows the finger with growing resistance over `range`. */
  fun resist(height: Float, lower: Float, upper: Float, range: Float): Float {
    val span = max(range, 1f)
    if (height > upper) return upper + band(height - upper, span)
    if (height < lower) return lower - band(lower - height, span)
    return height
  }

  private fun band(excess: Float, span: Float): Float = (1 - 1 / (excess * 0.55f / span + 1)) * span

  /** 0 at the lowest detent, 1 at the highest. */
  fun progress(height: Float, heights: FloatArray): Float {
    if (heights.isEmpty()) return 0f
    val low = heights.first()
    val high = heights.last()
    return if (high > low) (height - low) / (high - low) else 0f
  }

  /**
   * 0 at or below the second-highest detent, 1 at the highest: where the scrim fades in and riding
   * controls fade out.
   */
  fun topFade(height: Float, heights: FloatArray): Float {
    if (heights.size < 2) return 0f
    val start = heights[heights.size - 2]
    val end = heights[heights.size - 1]
    if (end <= start) return 0f
    return ((height - start) / (end - start)).coerceIn(0f, 1f)
  }
}
