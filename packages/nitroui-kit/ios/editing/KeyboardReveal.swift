internal import UIKit

/// Keeps a focused editor visible above the docked keyboard inside its scroll view.
///
/// UIKit only scrolls a table or collection view controller for the keyboard. The app reserves the
/// space with `useKeyboardInset()`; this scrolls the editor into the part of the
/// scroll view the keyboard leaves visible, once the keyboard and that layout have settled.
@MainActor
final class KeyboardReveal {
  /// Space kept between the revealed rect and the keyboard or the top edge.
  static let margin: CGFloat = 16

  private weak var editor: UIView?
  private var observers: [NSObjectProtocol] = []
  private var keyboardFrame: CGRect = .null

  init(editor: UIView) {
    self.editor = editor
  }

  func began() {
    if observers.isEmpty {
      let center = NotificationCenter.default
      for name in [UIResponder.keyboardDidShowNotification, UIResponder.keyboardDidChangeFrameNotification] {
        observers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] note in
          let frame = (note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue
          MainActor.assumeIsolated {
            self?.keyboardFrame = frame ?? .null
            self?.schedule()
          }
        })
      }
    }
    // Focus can move between fields while the keyboard stays up.
    schedule()
  }

  func ended() {
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
    observers = []
  }

  private func schedule() {
    // The app's layout follows the keyboard inset through React, so reveal after it commits.
    DispatchQueue.main.async { [weak self] in self?.reveal() }
  }

  private func reveal() {
    guard let editor, editor.isFirstResponder, let window = editor.window,
          let scroll = Self.enclosingScrollView(of: editor) else { return }
    let viewport = scroll.convert(scroll.bounds, to: window)
    var bottom = viewport.maxY - scroll.adjustedContentInset.bottom
    if !keyboardFrame.isNull {
      let keyboard = window.screen.coordinateSpace.convert(keyboardFrame, to: window)
      if keyboard.minY < window.bounds.maxY { bottom = min(bottom, keyboard.minY) }
    }
    let top = viewport.minY + scroll.adjustedContentInset.top
    let target = editor.convert(editor.bounds, to: window)
    let delta = KeyboardReveal.scrollDelta(
      target: target.minY...target.maxY, visible: top...max(top, bottom), margin: Self.margin
    )
    guard delta != 0 else { return }
    let minOffset = -scroll.adjustedContentInset.top
    let maxOffset = max(minOffset, scroll.contentSize.height + scroll.adjustedContentInset.bottom - scroll.bounds.height)
    let offset = min(max(scroll.contentOffset.y + delta, minOffset), maxOffset)
    guard offset != scroll.contentOffset.y else { return }
    scroll.setContentOffset(
      CGPoint(x: scroll.contentOffset.x, y: offset), animated: !UIAccessibility.isReduceMotionEnabled
    )
  }

  /// How far to scroll so `target` sits inside `visible` with `margin`. Positive scrolls content up.
  /// A target taller than the visible span keeps its top in view.
  nonisolated static func scrollDelta(
    target: ClosedRange<CGFloat>, visible: ClosedRange<CGFloat>, margin: CGFloat
  ) -> CGFloat {
    let span = visible.upperBound - visible.lowerBound
    if target.upperBound - target.lowerBound + 2 * margin > span {
      return target.lowerBound - margin - visible.lowerBound
    }
    if target.upperBound + margin > visible.upperBound { return target.upperBound + margin - visible.upperBound }
    if target.lowerBound - margin < visible.lowerBound { return target.lowerBound - margin - visible.lowerBound }
    return 0
  }

  /// The nearest scrolling ancestor. A text view is itself a scroll view, so start at its parent.
  static func enclosingScrollView(of view: UIView) -> UIScrollView? {
    var current = view.superview
    while let candidate = current {
      if let scroll = candidate as? UIScrollView, scroll.isScrollEnabled { return scroll }
      current = candidate.superview
    }
    return nil
  }
}
