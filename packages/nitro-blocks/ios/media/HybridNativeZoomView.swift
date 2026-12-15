internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridNativeZoomView: HybridNativeZoomViewSpec {
  typealias AllowedChildrenType = Never

  private let zoom = ZoomImageScrollView(frame: .zero)
  var view: UIView { zoom }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var image: (any HybridImageSpec)? {
    didSet { zoom.image = image?.uiImage }
  }
  var maxZoom: Double = 4 { didSet { zoom.maxZoom = CGFloat(maxZoom) } }
  var doubleTapZoom: Double = 2.5 { didSet { zoom.doubleTapZoom = CGFloat(doubleTapZoom) } }
  var reducedMotion = false { didSet { zoom.reducedMotion = reducedMotion } }
  var springDuration: Double = 0.3 { didSet { zoom.springDuration = springDuration } }
  var springDamping: Double = 0.86 { didSet { zoom.springDamping = springDamping } }
  var accessibilityText = "" { didSet { zoom.alt = accessibilityText } }
  var zoomInLabel = "" { didSet { zoom.zoomInLabel = zoomInLabel } }
  var zoomOutLabel = "" { didSet { zoom.zoomOutLabel = zoomOutLabel } }
  var onZoomChange: (any Callback<(Double), Void>)? {
    didSet {
      guard let callback = onZoomChange else {
        zoom.onZoomChange = nil
        return
      }
      zoom.onZoomChange = { scale in
        DispatchQueue.main.async {
          do { try callback.callSync(Double(scale)) } catch { UIErrorHandler.report(error) }
        }
      }
    }
  }
  var onSingleTap: (any Callback<(), Void>)? {
    didSet {
      guard let callback = onSingleTap else {
        zoom.onSingleTap = nil
        return
      }
      zoom.onSingleTap = {
        do { try callback.callSync() } catch { UIErrorHandler.report(error) }
      }
    }
  }

  func resetZoom(animated: Bool) throws {
    zoom.resetZoom(animated: animated)
  }
}
