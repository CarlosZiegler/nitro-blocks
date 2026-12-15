internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The auto-skeleton walk recognizes this class and skips the subtree. It is not a bone.
final class SkeletonIgnoreView: UIView {
  override init(frame: CGRect) {
    super.init(frame: frame)
    isAccessibilityElement = false
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("SkeletonIgnoreView is created in code.")
  }
}

final class HybridNativeSkeletonIgnore: HybridNativeSkeletonIgnoreSpec {
  typealias AllowedChildrenType = any View

  let view = SkeletonIgnoreView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
  }

  func afterUpdate() {}
}
