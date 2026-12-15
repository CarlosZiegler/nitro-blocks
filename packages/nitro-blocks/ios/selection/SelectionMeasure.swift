internal import NitroLayout
internal import NitroUIRenderer
internal import UIKit

func registerSelectionMeasure(_ node: borrowing LayoutNode, view: UIView) {
  let pointer = Unmanaged.passUnretained(view).toOpaque()
  NLSetMeasureCallback(node.ref, pointer) { pointer, width, widthMode, height, heightMode in
    guard let pointer else { return NLSize(width: 0, height: 0) }
    let view = Unmanaged<UIView>.fromOpaque(pointer).takeUnretainedValue()
    let constraint = widthMode == NLMeasureUndefined || !width.isFinite
      ? CGFloat.greatestFiniteMagnitude : CGFloat(width)
    let size = view.sizeThatFits(CGSize(width: constraint, height: .greatestFiniteMagnitude))
    return NLSize(width: fit(size.width, width, widthMode), height: fit(size.height, height, heightMode))
  }
}

private func fit(_ preferred: CGFloat, _ limit: Float, _ mode: NLConstraintMode) -> Float {
  let preferred = Float(ceil(preferred))
  guard limit.isFinite else { return preferred }
  if mode == NLMeasureExactly { return limit }
  if mode == NLMeasureAtMost { return min(limit, preferred) }
  return preferred
}

func selectionTapSize(_ size: CGSize, minimumWidth: CGFloat = 48) -> CGSize {
  CGSize(width: max(minimumWidth, size.width), height: max(48, size.height))
}
