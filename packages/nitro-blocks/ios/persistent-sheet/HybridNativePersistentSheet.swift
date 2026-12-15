internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativePersistentSheet: HybridNativePersistentSheetSpec {
  typealias AllowedChildrenType = any View

  let view = PersistentSheetView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var detents: [PersistentSheetDetent] = [] {
    didSet { view.detents = detents }
  }
  var springResponse: Double = 0.3 {
    didSet { view.springResponse = CGFloat(springResponse) }
  }
  var springDamping: Double = 0.86 {
    didSet { view.springDamping = CGFloat(springDamping) }
  }
  var reduceMotion = false {
    didSet { view.reduceMotion = reduceMotion }
  }
  var dragEnabled = true {
    didSet { view.dragEnabled = dragEnabled }
  }
  var expandOnKeyboard = true {
    didSet { view.expandOnKeyboard = expandOnKeyboard }
  }
  var label = "" {
    didSet { view.accessibilityLabel = label.isEmpty ? nil : label }
  }
  var onSnap: (any Callback<(Double, String), Void>)? {
    didSet {
      guard let callback = onSnap else {
        view.onSnap = nil
        return
      }
      view.onSnap = { index, reason in
        do {
          try callback.callSync((Double(index), reason.rawValue))
        } catch {
          UIErrorHandler.report(error)
        }
      }
    }
  }
  var onPosition: (any Callback<(Double, Double), Void>)? {
    didSet {
      guard let callback = onPosition else {
        view.onPosition = nil
        return
      }
      view.onPosition = { height, progress in
        do {
          try callback.callSync((Double(height), Double(progress)))
        } catch {
          UIErrorHandler.report(error)
        }
      }
    }
  }

  func snapTo(index: Double, animated: Bool) throws {
    guard index.isFinite else { return }
    view.snapTo(Int(index.rounded()), animated: animated)
  }
}
