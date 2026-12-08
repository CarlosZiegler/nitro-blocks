package com.margelo.nitro.uikit

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max

/**
 * The values an effect eases natively between frames: the audio level, the stage blend and the
 * two springs of the Gooey indicator. JavaScript only sets the targets. Mirrors `EffectMotion.swift`.
 */
internal class EffectMotion {
  var level = 0.0
  var levelTarget = 0.0
  var band0 = 0.0
  var band1 = 0.0
  var band2 = 0.0
  var band3 = 0.0
  var band0Target = 0.0
  var band1Target = 0.0
  var band2Target = 0.0
  var band3Target = 0.0
  /** Seconds to rise and to fall most (95%) of the way. Zero follows at once. */
  var attack = 0.08
  var release = 0.3

  var stage = 0.0
  var stageTarget = 0.0
  /** Seconds for one stage step. Zero snaps. */
  var transition = 0.4

  var head = 0.0
  var tail = 0.0
  var indexTarget = 0.0
  private var headVelocity = 0.0
  private var tailVelocity = 0.0

  fun settle() {
    level = levelTarget
    band0 = band0Target
    band1 = band1Target
    band2 = band2Target
    band3 = band3Target
    stage = stageTarget
    head = indexTarget
    tail = indexTarget
    headVelocity = 0.0
    tailVelocity = 0.0
  }

  /** Advances by [dt] seconds. Returns true while anything is still moving. */
  fun advance(dt: Double): Boolean {
    var moving = false
    val levelNext = easeEnvelope(level, levelTarget, dt)
    level = levelNext.first
    moving = moving || levelNext.second

    val b0 = easeEnvelope(band0, band0Target, dt)
    band0 = b0.first
    moving = moving || b0.second

    val b1 = easeEnvelope(band1, band1Target, dt)
    band1 = b1.first
    moving = moving || b1.second

    val b2 = easeEnvelope(band2, band2Target, dt)
    band2 = b2.first
    moving = moving || b2.second

    val b3 = easeEnvelope(band3, band3Target, dt)
    band3 = b3.first
    moving = moving || b3.second

    if (transition <= 0) {
      stage = stageTarget
      head = indexTarget
      tail = indexTarget
      headVelocity = 0.0
      tailVelocity = 0.0
      return moving
    }
    val step = dt / transition
    if (abs(stageTarget - stage) <= step) {
      stage = stageTarget
    } else {
      stage += if (stageTarget > stage) step else -step
      moving = true
    }
    // The head leads with a stiff spring and the tail follows with a softer one, so the selection
    // stretches toward the new segment and then gathers there.
    val headMoving = spring(true, 7 / transition, 0.82, dt)
    val tailMoving = spring(false, 4 / transition, 1.0, dt)
    return moving || headMoving || tailMoving
  }

  val easedStage: Double
    get() {
      val base = floor(stage)
      val fraction = stage - base
      return base + fraction * fraction * (3 - 2 * fraction)
    }

  private fun easeEnvelope(current: Double, target: Double, dt: Double): Pair<Double, Boolean> {
    val seconds = if (target > current) attack else release
    if (seconds <= 0) return target to false
    val next = current + (target - current) * (1 - exp(-dt * 3 / seconds))
    return if (abs(target - next) < 0.002) target to false else next to true
  }

  private fun spring(isHead: Boolean, omega: Double, damping: Double, dt: Double): Boolean {
    var value = if (isHead) head else tail
    var velocity = if (isHead) headVelocity else tailVelocity
    val steps = max(1, ceil(dt * 120).toInt())
    val h = dt / steps
    repeat(steps) {
      val acceleration = -omega * omega * (value - indexTarget) - 2 * damping * omega * velocity
      velocity += acceleration * h
      value += velocity * h
    }
    val settled = abs(value - indexTarget) < 0.001 && abs(velocity) < 0.001
    if (settled) {
      value = indexTarget
      velocity = 0.0
    }
    if (isHead) {
      head = value
      headVelocity = velocity
    } else {
      tail = value
      tailVelocity = velocity
    }
    return !settled
  }
}
