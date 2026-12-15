import Foundation

/// The content bottom in the scroll view's superview.
/// `UIScrollView.convert(_:to:)` already subtracts `bounds.origin.y`, which is the content offset.
/// Callers pass `contentSize.height` and must not subtract the offset again.
struct DockContentPoint {
  var contentHeight: Double
  var contentOffsetY: Double
  var scrollMinY: Double
}

func dockContentBottomY(_ point: DockContentPoint) -> Double {
  point.contentHeight - point.contentOffsetY + point.scrollMinY
}

/// One point of slop, matching `contentOccludes`.
func dockContentOccludes(contentBottomY: Double, barMinY: Double) -> Bool {
  contentBottomY > barMinY + 1
}
