internal import CoreGraphics
internal import Foundation

/// A damped spring toward a target height, solved in closed form so a long frame never makes it
/// unstable. Velocities are in points per second; positive grows the sheet.
struct SheetSpring {
  let target: CGFloat
  private let displacement: CGFloat
  private let velocity: CGFloat
  private let angular: CGFloat
  private let ratio: CGFloat

  /// `response` is the perceptual period in seconds and `dampingRatio` 1 means no overshoot,
  /// matching `motion.spring` tokens.
  init(from: CGFloat, to target: CGFloat, velocity: CGFloat, response: CGFloat, dampingRatio: CGFloat) {
    self.target = target
    displacement = from - target
    self.velocity = velocity
    angular = 2 * .pi / max(response, 0.05)
    ratio = max(dampingRatio, 0.05)
  }

  /// Position and velocity after `time` seconds.
  func state(at time: CGFloat) -> (position: CGFloat, velocity: CGFloat) {
    let x0 = displacement
    let v0 = velocity
    let w = angular
    if ratio < 0.999 {
      let decay = ratio * w
      let damped = w * sqrt(1 - ratio * ratio)
      let b = (v0 + decay * x0) / damped
      let envelope = exp(-decay * time)
      let cosine = cos(damped * time)
      let sine = sin(damped * time)
      let x = envelope * (x0 * cosine + b * sine)
      let v = envelope * ((b * damped - decay * x0) * cosine - (decay * b + x0 * damped) * sine)
      return (target + x, v)
    }
    if ratio <= 1.001 {
      let b = v0 + w * x0
      let envelope = exp(-w * time)
      return (target + envelope * (x0 + b * time), envelope * (b - w * (x0 + b * time)))
    }
    let root = sqrt(ratio * ratio - 1)
    let r1 = -w * (ratio - root)
    let r2 = -w * (ratio + root)
    let c2 = (v0 - r1 * x0) / (r2 - r1)
    let c1 = x0 - c2
    let e1 = exp(r1 * time)
    let e2 = exp(r2 * time)
    return (target + c1 * e1 + c2 * e2, c1 * r1 * e1 + c2 * r2 * e2)
  }

  func isSettled(_ state: (position: CGFloat, velocity: CGFloat)) -> Bool {
    abs(state.position - target) < 0.5 && abs(state.velocity) < 8
  }
}

/// The resting heights and the rules that pick one when a drag ends.
enum SheetSnap {
  /// A release faster than this always moves to the next detent in its direction.
  static let significantVelocity: CGFloat = 400
  /// How far ahead, in seconds of travel, a release is projected before picking the nearest detent.
  static let projection: CGFloat = 0.2

  /// Resolves fractions and points against the container. Heights stay strictly increasing and
  /// within the container, whatever mix of units the caller chose.
  static func heights(_ detents: [PersistentSheetDetent], container: CGFloat) -> [CGFloat] {
    guard container > 0 else { return [] }
    var previous: CGFloat = 0
    return detents.map { detent in
      let raw = detent.fraction > 0 ? CGFloat(detent.fraction) * container : CGFloat(detent.points)
      let height = min(container, max(raw, previous + 1))
      previous = height
      return height
    }
  }

  static func target(height: CGFloat, velocity: CGFloat, heights: [CGFloat]) -> Int {
    guard !heights.isEmpty else { return 0 }
    let projected = height + velocity * projection
    var best = nearest(projected, in: heights)
    if velocity >= significantVelocity, heights[best] <= height + 0.5 {
      best = heights.firstIndex { $0 > height + 0.5 } ?? heights.count - 1
    } else if velocity <= -significantVelocity, heights[best] >= height - 0.5 {
      best = heights.lastIndex { $0 < height - 0.5 } ?? 0
    }
    return best
  }

  static func nearest(_ height: CGFloat, in heights: [CGFloat]) -> Int {
    var best = 0
    for index in heights.indices where abs(heights[index] - height) < abs(heights[best] - height) {
      best = index
    }
    return best
  }

  /// Past either end the sheet follows the finger with growing resistance.
  static func resist(_ height: CGFloat, lower: CGFloat, upper: CGFloat, range: CGFloat) -> CGFloat {
    let span = max(range, 1)
    if height > upper { return upper + band(height - upper, span) }
    if height < lower { return lower - band(lower - height, span) }
    return height
  }

  private static func band(_ excess: CGFloat, _ span: CGFloat) -> CGFloat {
    (1 - 1 / (excess * 0.55 / span + 1)) * span
  }

  /// 0 at the lowest detent, 1 at the highest.
  static func progress(_ height: CGFloat, heights: [CGFloat]) -> CGFloat {
    guard let low = heights.first, let high = heights.last, high > low else { return 0 }
    return (height - low) / (high - low)
  }

  /// 0 at or below the second-highest detent, 1 at the highest: where the scrim fades in and
  /// riding controls fade out.
  static func topFade(_ height: CGFloat, heights: [CGFloat]) -> CGFloat {
    guard heights.count >= 2 else { return 0 }
    let start = heights[heights.count - 2]
    let end = heights[heights.count - 1]
    guard end > start else { return 0 }
    return min(max((height - start) / (end - start), 0), 1)
  }
}
