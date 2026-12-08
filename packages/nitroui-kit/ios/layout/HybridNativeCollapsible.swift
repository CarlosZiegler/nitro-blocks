internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// A clipping region for disclosure content. React owns its height (zero while collapsed, the
/// content height while expanded). When `expanded` changes, this view solves the screen's layout
/// again inside a UIKit animation, so the region and every view that moves with it animate
/// natively. The renderer's own layout pass after the commit then finds the same frames.
final class HybridNativeCollapsible: HybridNativeCollapsibleSpec {
  typealias AllowedChildrenType = any View

  let view = UIView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var expanded = false
  var duration: Double = 0
  private var appliedExpanded: Bool?

  override init() throws {
    try super.init()
    view.clipsToBounds = true
  }

  func afterUpdate() {
    let previous = appliedExpanded
    appliedExpanded = expanded
    guard let previous, previous != expanded, canAnimate else { return }
    animateLayout(expanding: expanded)
  }

  private var canAnimate: Bool {
    // The theme sets the duration to zero when the system or the app reduces motion.
    guard duration > 0, view.window != nil else {
      return false
    }
    // Recycled list cells size themselves after layout; let the list own that change.
    var ancestor = view.superview
    while let current = ancestor {
      if current is UICollectionViewCell { return false }
      ancestor = current.superview
    }
    return true
  }

  private func animateLayout(expanding: Bool) {
    let node = layoutNode.ref
    let root = Self.layoutRoot(of: node)
    if expanding {
      // Content mounted in this commit has no frame yet. Place it at rest inside the closed
      // region first so only the region and the views around it move.
      NLSetHeight(node, 0, NLPoint)
      UIView.performWithoutAnimation { Self.solve(root) }
      NLSetHeight(node, .nan, NLPoint)
    }
    UIView.animate(
      withDuration: duration, delay: 0,
      options: [.curveEaseInOut, .beginFromCurrentState, .allowUserInteraction]
    ) {
      Self.solve(root)
    }
  }

  private static func layoutRoot(of node: NLNodeRef) -> NLNodeRef {
    var root = node
    while let parent = NLParent(root), parent != NLNullNode() {
      root = parent
    }
    return root
  }

  /// Solves with the root's current size, as the renderer does for the window's root view.
  private static func solve(_ root: NLNodeRef) {
    let frame = NLGetFrame(root)
    NLSolve(root, frame.width, frame.height)
    NLApplyLayout(root)
  }
}
