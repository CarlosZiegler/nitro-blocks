internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Scales itself while the control inside it is pressed. It follows a `SemanticsControl`'s
/// pressed state or a `UIControl`'s own touch events, so the scroll delay and touch cancellation
/// of the control apply unchanged and a disabled control, which tracks no touches, never scales.
final class PressScaleView: UIView {
  var pressedScale: CGFloat = 1
  var pressInDuration: TimeInterval = 0.08
  var releaseDuration: TimeInterval = 0.3
  var releaseDampingRatio: CGFloat = 0.86
  /// False (reduced motion) keeps the content at full size; the control's own highlight remains.
  /// Turning it off mid-press ends the running spring at rest.
  var animated = true {
    didSet {
      guard animated != oldValue, !animated else { return }
      layer.removeAllAnimations()
      transform = .identity
    }
  }

  private weak var control: UIControl?
  private weak var semantics: SemanticsControl?
  private var pressed = false

  override func didAddSubview(_ subview: UIView) {
    super.didAddSubview(subview)
    guard control == nil, semantics == nil else { return }
    if let added = subview as? SemanticsControl {
      attach(added)
    } else if let added = subview as? UIControl {
      attach(added)
    }
  }

  override func willRemoveSubview(_ subview: UIView) {
    if subview === control || subview === semantics { detach() }
    super.willRemoveSubview(subview)
  }

  private func attach(_ added: SemanticsControl) {
    semantics = added
    added.onPressedChange = { [weak self] pressed in
      guard let self else { return }
      self.setPressed(pressed, animated: self.animated)
    }
  }

  private func attach(_ added: UIControl) {
    control = added
    added.addTarget(self, action: #selector(pressIn), for: [.touchDown, .touchDragEnter])
    added.addTarget(
      self, action: #selector(pressOut),
      for: [.touchUpInside, .touchUpOutside, .touchDragExit, .touchCancel])
  }

  private func detach() {
    control?.removeTarget(self, action: nil, for: .allEvents)
    control = nil
    semantics?.onPressedChange = nil
    semantics = nil
    setPressed(false, animated: false)
  }

  @objc private func pressIn() { setPressed(true, animated: animated) }
  @objc private func pressOut() { setPressed(false, animated: animated) }

  func setPressed(_ next: Bool, animated: Bool) {
    guard next != pressed else { return }
    pressed = next
    guard self.animated else {
      transform = .identity
      return
    }
    let scale = next ? pressedScale : 1
    let target = CGAffineTransform(scaleX: scale, y: scale)
    guard animated, pressedScale != 1 else {
      transform = target
      return
    }
    // A firm press-in and the theme's snappy release, the same model as Button.
    UIView.animate(
      withDuration: next ? pressInDuration : releaseDuration, delay: 0,
      usingSpringWithDamping: next ? 1 : releaseDampingRatio, initialSpringVelocity: 0,
      options: [.allowUserInteraction, .beginFromCurrentState]
    ) {
      self.transform = target
    }
  }
}

final class HybridNativePressScale: HybridNativePressScaleSpec {
  typealias AllowedChildrenType = any View

  let view = PressScaleView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var pressedScale: Double = 1 {
    didSet { view.pressedScale = CGFloat(pressedScale) }
  }
  var animated = true {
    didSet { view.animated = animated }
  }
  var pressInDuration: Double = 0.08 {
    didSet { view.pressInDuration = pressInDuration }
  }
  var releaseDuration: Double = 0.3 {
    didSet { view.releaseDuration = releaseDuration }
  }
  var releaseDampingRatio: Double = 0.86 {
    didSet { view.releaseDampingRatio = CGFloat(releaseDampingRatio) }
  }
}
