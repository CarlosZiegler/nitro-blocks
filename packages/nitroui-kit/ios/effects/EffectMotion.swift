internal import Foundation

/// The values an effect eases natively between frames: the audio level, the stage blend and the
/// two springs of the Gooey indicator. JavaScript only sets the targets.
struct EffectMotion {
  var level: Double = 0
  var levelTarget: Double = 0
  var band0: Double = 0
  var band1: Double = 0
  var band2: Double = 0
  var band3: Double = 0
  var band0Target: Double = 0
  var band1Target: Double = 0
  var band2Target: Double = 0
  var band3Target: Double = 0
  /// Seconds to rise and to fall most (95%) of the way. Zero follows at once.
  var attack: Double = 0.08
  var release: Double = 0.3

  /// Linear stage position; `easedStage` is what the shader receives.
  var stage: Double = 0
  var stageTarget: Double = 0
  /// Seconds for one stage step. Zero snaps.
  var transition: Double = 0.4

  var head: Double = 0
  var tail: Double = 0
  var indexTarget: Double = 0
  private var headVelocity: Double = 0
  private var tailVelocity: Double = 0

  /// Jumps every value to its target, e.g. on the first frame or under a critical thermal state.
  mutating func settle() {
    level = levelTarget
    band0 = band0Target
    band1 = band1Target
    band2 = band2Target
    band3 = band3Target
    stage = stageTarget
    head = indexTarget
    tail = indexTarget
    headVelocity = 0
    tailVelocity = 0
  }

  /// Advances by `dt` seconds. Returns true while anything is still moving.
  mutating func advance(_ dt: Double) -> Bool {
    var moving = false

    moving = Self.easeEnvelope(&level, to: levelTarget, attack: attack, release: release, dt: dt) || moving
    moving = Self.easeEnvelope(&band0, to: band0Target, attack: attack, release: release, dt: dt) || moving
    moving = Self.easeEnvelope(&band1, to: band1Target, attack: attack, release: release, dt: dt) || moving
    moving = Self.easeEnvelope(&band2, to: band2Target, attack: attack, release: release, dt: dt) || moving
    moving = Self.easeEnvelope(&band3, to: band3Target, attack: attack, release: release, dt: dt) || moving

    if transition <= 0 {
      stage = stageTarget
    } else {
      let step = dt / transition
      if abs(stageTarget - stage) <= step { stage = stageTarget } else {
        stage += stageTarget > stage ? step : -step
        moving = true
      }
    }

    if transition <= 0 {
      head = indexTarget
      tail = indexTarget
      headVelocity = 0
      tailVelocity = 0
    } else {
      // The head leads with a stiff spring and the tail follows with a softer one, so the
      // selection stretches toward the new segment and then gathers there.
      moving = Self.spring(&head, &headVelocity, to: indexTarget, omega: 7 / transition, damping: 0.82, dt: dt) || moving
      moving = Self.spring(&tail, &tailVelocity, to: indexTarget, omega: 4 / transition, damping: 1, dt: dt) || moving
    }
    return moving
  }

  /// The stage with each step eased in and out.
  var easedStage: Double {
    let base = floor(stage)
    let fraction = stage - base
    return base + fraction * fraction * (3 - 2 * fraction)
  }

  private static func easeEnvelope(
    _ value: inout Double, to target: Double, attack: Double, release: Double, dt: Double
  ) -> Bool {
    let seconds = target > value ? attack : release
    if seconds <= 0 {
      value = target
      return false
    }
    value += (target - value) * (1 - exp(-dt * 3 / seconds))
    if abs(target - value) < 0.002 {
      value = target
      return false
    }
    return true
  }

  private static func spring(
    _ value: inout Double, _ velocity: inout Double, to target: Double, omega: Double, damping: Double, dt: Double
  ) -> Bool {
    // Sub-steps keep the spring stable at 30 fps.
    let steps = max(1, Int(ceil(dt / (1.0 / 120))))
    let h = dt / Double(steps)
    for _ in 0..<steps {
      let acceleration = -omega * omega * (value - target) - 2 * damping * omega * velocity
      velocity += acceleration * h
      value += velocity * h
    }
    if abs(value - target) < 0.001 && abs(velocity) < 0.001 {
      value = target
      velocity = 0
      return false
    }
    return true
  }
}
