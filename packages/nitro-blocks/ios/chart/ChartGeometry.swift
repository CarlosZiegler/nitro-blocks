internal import UIKit

/// Builds Core Graphics paths from the unit-square data JavaScript sends (see `nitro-blocks/charts`).
/// Every shape keeps the same element structure across values, so Core Animation can morph it.
enum ChartGeometry {
  static let move = 0.0

  /// The path data of one series, scaled to `size`. Moves start runs; every segment is a cubic.
  static func linePath(_ data: ArraySlice<Double>, size: CGSize) -> CGPath {
    let path = CGMutablePath()
    var index = data.startIndex
    let w = size.width
    let h = size.height
    while index < data.endIndex {
      if data[index] == move {
        guard index + 2 < data.endIndex else { break }
        path.move(to: CGPoint(x: data[index + 1] * w, y: data[index + 2] * h))
        index += 3
      } else {
        guard index + 6 < data.endIndex else { break }
        path.addCurve(
          to: CGPoint(x: data[index + 5] * w, y: data[index + 6] * h),
          control1: CGPoint(x: data[index + 1] * w, y: data[index + 2] * h),
          control2: CGPoint(x: data[index + 3] * w, y: data[index + 4] * h)
        )
        index += 7
      }
    }
    return path
  }

  /// The line closed down to `baseline` under each run, for the area fill.
  static func areaPath(_ data: ArraySlice<Double>, baseline: Double, size: CGSize) -> CGPath {
    let path = CGMutablePath()
    var index = data.startIndex
    let w = size.width
    let h = size.height
    let floor = baseline * h
    var runStart: CGPoint?
    var last = CGPoint.zero
    func close() {
      guard let start = runStart else { return }
      path.addLine(to: CGPoint(x: last.x, y: floor))
      path.addLine(to: CGPoint(x: start.x, y: floor))
      path.closeSubpath()
      runStart = nil
    }
    while index < data.endIndex {
      if data[index] == move {
        guard index + 2 < data.endIndex else { break }
        close()
        let point = CGPoint(x: data[index + 1] * w, y: data[index + 2] * h)
        path.move(to: point)
        runStart = point
        last = point
        index += 3
      } else {
        guard index + 6 < data.endIndex else { break }
        last = CGPoint(x: data[index + 5] * w, y: data[index + 6] * h)
        path.addCurve(
          to: last,
          control1: CGPoint(x: data[index + 1] * w, y: data[index + 2] * h),
          control2: CGPoint(x: data[index + 3] * w, y: data[index + 4] * h)
        )
        index += 7
      }
    }
    close()
    return path
  }

  /// Whether two encoded paths have the same commands, so one can morph into the other.
  static func compatible(_ a: ArraySlice<Double>, _ b: ArraySlice<Double>) -> Bool {
    guard a.count == b.count else { return false }
    var i = a.startIndex
    var j = b.startIndex
    while i < a.endIndex {
      if a[i] != b[j] { return false }
      let step = a[i] == move ? 3 : 7
      i += step
      j += step
    }
    return true
  }

  /// A bar as a rectangle whose corners are always four cubic arcs (a radius of zero keeps the
  /// element), so a bar can grow from nothing and morph between heights without a jump.
  /// `from` is the baseline side and `to` the far end along the value axis.
  static func barPath(
    cross0: CGFloat, cross1: CGFloat, from: CGFloat, to: CGFloat,
    radius: CGFloat, corners: Int, vertical: Bool, squircle: Bool = false
  ) -> CGPath {
    let thickness = abs(cross1 - cross0)
    let length = abs(to - from)
    let limit = min(thickness / 2, length / 2)
    // A squircle corner starts further along each edge and pulls its handles toward the corner,
    // so the curvature ramps up instead of jumping (continuous corners).
    let reach: CGFloat = squircle ? 1.5 : 1
    let far = corners & 1 != 0 ? min(radius * reach, limit) : 0
    let near = corners & 2 != 0 ? min(radius * reach, limit) : 0
    // Work along (value, cross) and map to (x, y) at the end.
    let direction: CGFloat = to >= from ? 1 : -1
    func point(_ value: CGFloat, _ cross: CGFloat) -> CGPoint {
      vertical ? CGPoint(x: cross, y: value) : CGPoint(x: value, y: cross)
    }
    let k: CGFloat = squircle ? 0.82 : 0.5523
    let path = CGMutablePath()
    let c0 = min(cross0, cross1)
    let c1 = max(cross0, cross1)
    // Start on the baseline at cross0 and go around: baseline → far end → back.
    path.move(to: point(from + direction * near, c0))
    path.addLine(to: point(to - direction * far, c0))
    path.addCurve(
      to: point(to, c0 + far),
      control1: point(to - direction * far * (1 - k), c0),
      control2: point(to, c0 + far * (1 - k))
    )
    path.addLine(to: point(to, c1 - far))
    path.addCurve(
      to: point(to - direction * far, c1),
      control1: point(to, c1 - far * (1 - k)),
      control2: point(to - direction * far * (1 - k), c1)
    )
    path.addLine(to: point(from + direction * near, c1))
    path.addCurve(
      to: point(from, c1 - near),
      control1: point(from + direction * near * (1 - k), c1),
      control2: point(from, c1 - near * (1 - k))
    )
    path.addLine(to: point(from, c0 + near))
    path.addCurve(
      to: point(from + direction * near, c0),
      control1: point(from, c0 + near * (1 - k)),
      control2: point(from + direction * near * (1 - k), c0)
    )
    path.closeSubpath()
    return path
  }

  /// The arc every ring segment strokes: a full turn from the top, or a symmetric arc over the top.
  static func ringPath(center: CGPoint, radius: CGFloat, sweep: Double) -> CGPath {
    let turn = min(max(sweep, 0.05), 1)
    let start: CGFloat = turn >= 1 ? -.pi / 2 : -.pi / 2 - .pi * CGFloat(turn)
    let end = start + 2 * .pi * CGFloat(turn)
    return UIBezierPath(arcCenter: center, radius: max(radius, 0), startAngle: start, endAngle: end, clockwise: true).cgPath
  }

  /// Nearest index in ascending positions, ties to the left. -1 when empty.
  static func nearest(_ positions: [Double], _ x: Double) -> Int {
    guard !positions.isEmpty, x.isFinite else { return -1 }
    var low = 0
    var high = positions.count - 1
    while low < high {
      let middle = (low + high) / 2
      if positions[middle] < x { low = middle + 1 } else { high = middle }
    }
    if low > 0, x - positions[low - 1] <= positions[low] - x { return low - 1 }
    return low
  }
}
