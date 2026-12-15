internal import NitroModules
internal import NitroUIRenderer
internal import QuartzCore
internal import UIKit

/// Tracks a sheet on every frame. A riding view moves with the sheet's top edge (its layout puts
/// its bottom edge at the container's bottom) and fades out between the two highest detents. A
/// scrim stays in place, fades in over the same range, and lowers the sheet when tapped.
final class SheetFollowerView: UIView, SheetObserver {
  var effect: SheetFollowerEffect = .ride {
    didSet { if oldValue != effect { refresh() } }
  }
  var maxOpacity: CGFloat = 1 {
    didSet { refresh() }
  }
  weak var sheet: PersistentSheetView? {
    didSet {
      guard oldValue !== sheet else { return }
      oldValue?.removeObserver(self)
      if let sheet { sheet.addObserver(self) } else { refresh() }
    }
  }
  var mirrorForRightToLeft = false {
    didSet { refresh() }
  }
  private let tap = UITapGestureRecognizer()

  var dimsContent: Bool { effect == .scrim }

  override init(frame: CGRect) {
    super.init(frame: frame)
    tap.addTarget(self, action: #selector(tapped))
    tap.isEnabled = false
    addGestureRecognizer(tap)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("SheetFollowerView is created in code.")
  }

  private func refresh() {
    if let sheet { sheetDidUpdate(sheet) } else { apply(rise: 0, fade: effect == .scrim ? 0 : 1) }
  }

  func sheetDidUpdate(_ sheet: PersistentSheetView) {
    let fade = SheetSnap.topFade(sheet.height, heights: sheet.heights)
    switch effect {
    case .ride: apply(rise: sheet.height, fade: 1 - fade)
    case .scrim: apply(rise: 0, fade: fade)
    }
  }

  private func apply(rise: CGFloat, fade: CGFloat) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    layer.transform = CATransform3DMakeTranslation(mirrorOffset, -rise, 0)
    CATransaction.commit()
    let scrim = effect == .scrim
    alpha = scrim ? fade * maxOpacity : fade
    let interactive = fade > 0.01
    isUserInteractionEnabled = interactive
    tap.isEnabled = scrim && interactive
    // The scrim is decoration: escape and the handle lower the sheet for assistive technologies.
    accessibilityElementsHidden = scrim || !interactive
  }

  /// The layout engine places views left to right; mirror within the container when the
  /// interface runs right to left.
  private var mirrorOffset: CGFloat {
    guard mirrorForRightToLeft, effectiveUserInterfaceLayoutDirection == .rightToLeft,
      let container = superview else { return 0 }
    return container.bounds.width - 2 * center.x
  }

  override var center: CGPoint {
    didSet { if mirrorForRightToLeft, center != oldValue { refresh() } }
  }

  @objc private func tapped() {
    sheet?.lowerFromTop(reason: .scrim)
  }

  #if DEBUG
  func probeTap() -> Bool {
    guard tap.isEnabled else { return false }
    tapped()
    return true
  }
  #endif
}

final class HybridNativeSheetFollower: HybridNativeSheetFollowerSpec {
  typealias AllowedChildrenType = any View

  let view = SheetFollowerView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var sheet: (any HybridNativePersistentSheetSpec)? {
    didSet { view.sheet = (sheet as? HybridNativePersistentSheet)?.view }
  }
  var effect: SheetFollowerEffect = .ride {
    didSet { view.effect = effect }
  }
  var maxOpacity: Double = 1 {
    didSet { view.maxOpacity = CGFloat(maxOpacity.isFinite ? min(max(maxOpacity, 0), 1) : 1) }
  }
  var mirrorForRightToLeft = false {
    didSet { view.mirrorForRightToLeft = mirrorForRightToLeft }
  }
}
