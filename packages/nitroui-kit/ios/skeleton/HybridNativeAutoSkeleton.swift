internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// Bone geometry. The numbers match `bones.ts`: one pill per text line, an image's frame, and one
/// block for a short button. Layout containers contribute nothing.
private struct SkeletonBone: Equatable {
  var rect: CGRect
  var radius: CGFloat
}

private let skeletonTextBarRatio: CGFloat = 0.62
private let skeletonMinBoneSide: CGFloat = 2
private let skeletonControlMaxExtent: CGFloat = 56
private let skeletonMinTextBar: CGFloat = 4
private let skeletonControlRadius: CGFloat = 8
private let skeletonTraceInterval: CFTimeInterval = 1.0 / 15.0
private let skeletonStaticTraceInterval: CFTimeInterval = 0.25

private struct SkeletonClip: Equatable {
  let bounds: CGRect
  let transform: CGAffineTransform
  let clipsBounds: Bool
  let radius: CGFloat
  let corners: CACornerMask
  let curve: CALayerCornerCurve
  let mask: CALayer?
  private let maskSample: CFTimeInterval?

  init(view: UIView, relativeTo parent: UIView) {
    let source = view.layer
    bounds = source.bounds
    clipsBounds = source.masksToBounds
    radius = source.cornerRadius
    corners = source.maskedCorners
    curve = source.cornerCurve
    mask = source.mask
    // A native mask can change in place without moving its owner.
    maskSample = mask == nil ? nil : CACurrentMediaTime()
    let origin = view.convert(bounds.origin, to: parent)
    let x = view.convert(CGPoint(x: bounds.minX + 1, y: bounds.minY), to: parent)
    let y = view.convert(CGPoint(x: bounds.minX, y: bounds.minY + 1), to: parent)
    transform = CGAffineTransform(
      a: x.x - origin.x, b: x.y - origin.y, c: y.x - origin.x, d: y.y - origin.y,
      tx: origin.x, ty: origin.y
    )
  }

  func makeLayer() -> CALayer {
    let layer = CALayer()
    layer.anchorPoint = .zero
    layer.bounds = bounds
    layer.position = CGPoint(x: transform.tx, y: transform.ty)
    layer.setAffineTransform(CGAffineTransform(a: transform.a, b: transform.b, c: transform.c, d: transform.d, tx: 0, ty: 0))
    layer.masksToBounds = clipsBounds
    layer.cornerRadius = radius
    layer.maskedCorners = corners
    layer.cornerCurve = curve
    layer.mask = mask.map { skeletonCopyMask($0.presentation() ?? $0) }
    return layer
  }
}

/// Copy the mask's alpha-producing layers. A source mask can only belong to its own layer.
private func skeletonCopyMask(_ source: CALayer) -> CALayer {
  source.displayIfNeeded()
  let copy: CALayer
  switch source {
  case let shape as CAShapeLayer:
    let mask = CAShapeLayer()
    mask.path = shape.path
    mask.fillColor = shape.fillColor
    mask.fillRule = shape.fillRule
    mask.strokeColor = shape.strokeColor
    mask.strokeStart = shape.strokeStart
    mask.strokeEnd = shape.strokeEnd
    mask.lineWidth = shape.lineWidth
    mask.lineCap = shape.lineCap
    mask.lineJoin = shape.lineJoin
    mask.miterLimit = shape.miterLimit
    mask.lineDashPattern = shape.lineDashPattern
    mask.lineDashPhase = shape.lineDashPhase
    copy = mask
  case let gradient as CAGradientLayer:
    let mask = CAGradientLayer()
    mask.colors = gradient.colors
    mask.locations = gradient.locations
    mask.startPoint = gradient.startPoint
    mask.endPoint = gradient.endPoint
    mask.type = gradient.type
    copy = mask
  case let text as CATextLayer:
    let mask = CATextLayer()
    mask.string = text.string
    mask.font = text.font
    mask.fontSize = text.fontSize
    mask.foregroundColor = text.foregroundColor
    mask.alignmentMode = text.alignmentMode
    mask.truncationMode = text.truncationMode
    mask.isWrapped = text.isWrapped
    copy = mask
  default:
    copy = CALayer()
  }
  copy.bounds = source.bounds
  copy.position = source.position
  copy.anchorPoint = source.anchorPoint
  copy.transform = source.transform
  copy.sublayerTransform = source.sublayerTransform
  copy.zPosition = source.zPosition
  copy.opacity = source.opacity
  copy.isHidden = source.isHidden
  copy.backgroundColor = source.backgroundColor
  copy.borderColor = source.borderColor
  copy.borderWidth = source.borderWidth
  copy.masksToBounds = source.masksToBounds
  copy.cornerRadius = source.cornerRadius
  copy.cornerCurve = source.cornerCurve
  copy.maskedCorners = source.maskedCorners
  copy.contents = source.contents
  copy.contentsGravity = source.contentsGravity
  copy.contentsScale = source.contentsScale
  copy.contentsRect = source.contentsRect
  copy.contentsCenter = source.contentsCenter
  copy.mask = source.mask.map(skeletonCopyMask)
  copy.sublayers = source.sublayers?.map(skeletonCopyMask)
  return copy
}

private indirect enum SkeletonDrawing: Equatable {
  case bones([SkeletonBone])
  case group([SkeletonDrawing])
  case clip(SkeletonClip, [SkeletonDrawing])

  func add(to layer: CALayer) {
    switch self {
    case let .bones(bones):
      let shape = CAShapeLayer()
      shape.frame = layer.bounds
      shape.bounds = layer.bounds
      let path = CGMutablePath()
      for bone in bones {
        path.addRoundedRect(in: bone.rect, cornerWidth: bone.radius, cornerHeight: bone.radius)
      }
      shape.path = path
      shape.fillColor = UIColor.black.cgColor
      layer.addSublayer(shape)
    case let .group(drawings):
      for drawing in drawings { drawing.add(to: layer) }
    case let .clip(clip, drawings):
      let clippingLayer = clip.makeLayer()
      layer.addSublayer(clippingLayer)
      for drawing in drawings { drawing.add(to: clippingLayer) }
    }
  }
}

private struct SkeletonTextLayout: Equatable {
  let text: NSAttributedString
  let font: UIFont?
  let bounds: CGRect
  let lines: Int
  let lineBreakMode: NSLineBreakMode
}

private final class SkeletonTextCacheEntry {
  let layout: SkeletonTextLayout
  let bones: [SkeletonBone]

  init(layout: SkeletonTextLayout, bones: [SkeletonBone]) {
    self.layout = layout
    self.bones = bones
  }
}

private func skeletonTextBar(_ line: CGRect) -> CGRect? {
  guard line.width >= skeletonMinBoneSide, line.height >= skeletonMinBoneSide else { return nil }
  let height = min(line.height, max(skeletonMinTextBar, line.height * skeletonTextBarRatio))
  return CGRect(x: line.minX, y: line.minY + (line.height - height) / 2, width: line.width, height: height)
}

private func skeletonVisualRadius(_ view: UIView) -> CGFloat {
  if view.layer.cornerRadius > 0 { return view.layer.cornerRadius }
  // A shadowed container keeps its fill and radius on the inner surface, not on itself.
  guard let inner = view.subviews.first else { return 0 }
  let sameSize = abs(inner.bounds.width - view.bounds.width) < 1 && abs(inner.bounds.height - view.bounds.height) < 1
  return sameSize ? inner.layer.cornerRadius : 0
}

private func skeletonFilled(_ view: UIView) -> Bool {
  let alpha = view.backgroundColor?.cgColor.alpha ?? view.layer.backgroundColor.map(\.alpha) ?? 0
  return alpha > 0.01
}

private func skeletonContains(_ view: UIView, where match: (UIView) -> Bool) -> Bool {
  for child in view.subviews {
    if child is SkeletonIgnoreView { continue }
    if match(child) || skeletonContains(child, where: match) { return true }
  }
  return false
}

private func skeletonControlRadius(_ view: UIView, frame: CGRect) -> CGFloat {
  let cap = min(frame.width, frame.height) / 2
  let radius = skeletonVisualRadius(view)
  let chosen = radius > 0 ? radius : min(skeletonControlRadius, cap)
  return min(chosen, cap)
}

private func skeletonTextBones(
  _ label: UILabel,
  relativeTo parent: UIView,
  cache: NSMapTable<UILabel, SkeletonTextCacheEntry>
) -> [SkeletonBone] {
  let attributed: NSAttributedString
  if let existing = label.attributedText, existing.length > 0 {
    attributed = existing
  } else if let text = label.text, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
    attributed = NSAttributedString(string: text, attributes: [.font: label.font ?? UIFont.systemFont(ofSize: 17)])
  } else {
    return []
  }
  let layout = SkeletonTextLayout(
    text: attributed, font: label.font, bounds: label.bounds,
    lines: label.numberOfLines, lineBreakMode: label.lineBreakMode
  )
  if let cached = cache.object(forKey: label), cached.layout == layout {
    return cached.bones.map { SkeletonBone(rect: label.convert($0.rect, to: parent), radius: $0.radius) }
  }
  guard !attributed.string.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return [] }

  let storage = NSTextStorage(attributedString: attributed)
  let manager = NSLayoutManager()
  let container = NSTextContainer(size: CGSize(width: max(label.bounds.width, 1), height: .greatestFiniteMagnitude))
  container.lineFragmentPadding = 0
  container.maximumNumberOfLines = label.numberOfLines
  container.lineBreakMode = label.lineBreakMode
  manager.addTextContainer(container)
  storage.addLayoutManager(manager)
  manager.ensureLayout(for: container)

  // UILabel centers the text block. TextKit's line fragments start at the top of the container.
  let textRect = label.textRect(forBounds: label.bounds, limitedToNumberOfLines: label.numberOfLines)
  let shiftY = textRect.minY
  var bones: [SkeletonBone] = []
  let glyphs = manager.glyphRange(for: container)
  let characters = attributed.string as NSString
  manager.enumerateLineFragments(forGlyphRange: glyphs) { _, usedRect, _, lineGlyphs, _ in
    let range = manager.characterRange(forGlyphRange: lineGlyphs, actualGlyphRange: nil)
    if characters.substring(with: range).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return }
    guard let bar = skeletonTextBar(usedRect.offsetBy(dx: 0, dy: shiftY)) else { return }
    bones.append(SkeletonBone(rect: bar, radius: bar.height / 2))
  }
  cache.setObject(SkeletonTextCacheEntry(layout: layout, bones: bones), forKey: label)
  return bones.map { SkeletonBone(rect: label.convert($0.rect, to: parent), radius: $0.radius) }
}

private func skeletonDrawing(
  in view: UIView,
  relativeTo parent: UIView,
  cache: NSMapTable<UILabel, SkeletonTextCacheEntry>
) -> SkeletonDrawing? {
  if view is SkeletonIgnoreView || view.isHidden { return nil }
  let clips = view.layer.masksToBounds || view.layer.mask != nil
  let coordinateView = clips ? view : parent
  let frame = view.convert(view.bounds, to: coordinateView)
  if frame.width < skeletonMinBoneSide || frame.height < skeletonMinBoneSide { return nil }

  let drawing: SkeletonDrawing?
  if let label = view as? UILabel {
    let bones = skeletonTextBones(label, relativeTo: coordinateView, cache: cache)
    drawing = bones.isEmpty ? nil : .bones(bones)
  } else {
    let short = frame.height <= skeletonControlMaxExtent
    let button = view.accessibilityTraits.contains(.button) && short
    let filled = skeletonFilled(view)
    let filledControl = filled && short
      && skeletonContains(view, where: { $0 is UILabel })
      && !skeletonContains(view, where: { $0 is UIImageView })
    if button || filledControl {
      drawing = .bones([SkeletonBone(rect: frame, radius: skeletonControlRadius(view, frame: frame))])
    } else if view is UIImageView || (view.subviews.isEmpty && filled) {
      let radius = min(skeletonVisualRadius(view), min(frame.width, frame.height) / 2)
      drawing = .bones([SkeletonBone(rect: frame, radius: radius)])
    } else {
      let children = view.subviews.compactMap { skeletonDrawing(in: $0, relativeTo: coordinateView, cache: cache) }
      if children.isEmpty { return nil }
      return clips ? .clip(SkeletonClip(view: view, relativeTo: parent), children) : .group(children)
    }
  }
  guard let drawing else { return nil }
  return clips ? .clip(SkeletonClip(view: view, relativeTo: parent), [drawing]) : drawing
}

/// Draws bones over children that stay laid out. The bones are layers, so the walk never sees them.
final class AutoSkeletonView: UIView {
  private let overlay = CALayer()
  private let boneLayer = CALayer()
  private let sweepLayer = CAGradientLayer()
  private let boneMask = CALayer()
  private let textCache = NSMapTable<UILabel, SkeletonTextCacheEntry>.weakToStrongObjects()
  var loading = false
  var animating = false
  var shimmer = false
  var cycleDuration: CFTimeInterval = 1.15
  var boneColor = UIColor(white: 0.85, alpha: 1)
  var highlight = UIColor.white.withAlphaComponent(0.55)
  private var drawing: [SkeletonDrawing] = []
  private var appliedCycle: CFTimeInterval = -1
  private var traceLink: CADisplayLink?
  private var staticTraceTimer: Timer?
  private var lastTrace: CFTimeInterval = 0

  override init(frame: CGRect) {
    super.init(frame: frame)
    isAccessibilityElement = false
    // The bones must stay inside the wrapper even if a descendant lays out past it.
    clipsToBounds = true
    boneLayer.backgroundColor = boneColor.cgColor
    overlay.mask = boneMask
    overlay.addSublayer(boneLayer)
    overlay.addSublayer(sweepLayer)
    layer.addSublayer(overlay)
    sweepLayer.startPoint = CGPoint(x: 0, y: 0.5)
    sweepLayer.endPoint = CGPoint(x: 1, y: 0.5)
    overlay.isHidden = true
    paint()
  }

  deinit {
    traceLink?.invalidate()
    staticTraceTimer?.invalidate()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("AutoSkeletonView is created in code.")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    // Direct children only. A descendant that set its own opacity keeps it.
    for child in subviews { child.alpha = loading ? 0 : 1 }
    accessibilityElementsHidden = loading
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    overlay.frame = bounds
    boneLayer.frame = overlay.bounds
    sweepLayer.frame = overlay.bounds
    boneMask.frame = overlay.bounds
    CATransaction.commit()
    if loading {
      rebuild()
    } else {
      drawing = []
      boneMask.sublayers = nil
      textCache.removeAllObjects()
      overlay.isHidden = true
    }
    syncMotion()
    syncTraceSchedule()
  }

  override func didAddSubview(_ subview: UIView) {
    super.didAddSubview(subview)
    if loading { subview.alpha = 0 }
    setNeedsLayout()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    syncMotion()
    syncTraceSchedule()
  }

  private func syncTraceSchedule() {
    let attached = loading && window != nil
    if attached && animating {
      if traceLink == nil {
        let link = CADisplayLink(target: self, selector: #selector(onTraceTick))
        link.preferredFrameRateRange = CAFrameRateRange(minimum: 15, maximum: 30, preferred: 15)
        link.add(to: .main, forMode: .common)
        traceLink = link
      }
    } else {
      traceLink?.invalidate()
      traceLink = nil
    }

    if attached && !animating {
      // UIKit has no descendant content-change notification. Keep a slower probe for
      // changes that never request layout on this host, even while the overlay is static.
      if staticTraceTimer == nil {
        let timer = Timer(timeInterval: skeletonStaticTraceInterval, repeats: true) { [weak self] _ in
          MainActor.assumeIsolated { self?.onTraceTick() }
        }
        timer.tolerance = 0.05
        RunLoop.main.add(timer, forMode: .common)
        staticTraceTimer = timer
      }
    } else {
      staticTraceTimer?.invalidate()
      staticTraceTimer = nil
    }
  }

  @objc private func onTraceTick() {
    guard loading, window != nil else { return }
    let now = CACurrentMediaTime()
    guard now - lastTrace >= skeletonTraceInterval else { return }
    let hadBones = !drawing.isEmpty
    rebuild()
    if hadBones != !drawing.isEmpty { syncMotion() }
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    if loading { return bounds.contains(point) ? self : nil }
    return super.hitTest(point, with: event)
  }

  func paint() {
    boneLayer.backgroundColor = boneColor.cgColor
    sweepLayer.colors = [UIColor.clear.cgColor, highlight.cgColor, UIColor.clear.cgColor]
  }

  private func rebuild() {
    lastTrace = CACurrentMediaTime()
    let found = subviews.compactMap { skeletonDrawing(in: $0, relativeTo: self, cache: textCache) }
    guard found != drawing else { return }
    drawing = found
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    boneMask.sublayers = nil
    for part in found { part.add(to: boneMask) }
    overlay.isHidden = found.isEmpty
    CATransaction.commit()
  }

  func syncMotion() {
    if appliedCycle != cycleDuration {
      appliedCycle = cycleDuration
      boneLayer.removeAnimation(forKey: "skeletonPulse")
      sweepLayer.removeAnimation(forKey: "shimmer")
    }
    let pulse = loading && animating && !shimmer && window != nil && !drawing.isEmpty
    let sweep = loading && animating && shimmer && window != nil && bounds.width > 0 && !drawing.isEmpty
    if pulse {
      sweepLayer.isHidden = true
      sweepLayer.removeAnimation(forKey: "shimmer")
      if boneLayer.animation(forKey: "skeletonPulse") == nil {
        let animation = CABasicAnimation(keyPath: "opacity")
        animation.fromValue = 1
        animation.toValue = 0.55
        animation.duration = max(cycleDuration / 2, 0.01)
        animation.autoreverses = true
        animation.repeatCount = .infinity
        animation.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
        animation.isRemovedOnCompletion = false
        boneLayer.add(animation, forKey: "skeletonPulse")
      }
    } else {
      boneLayer.removeAnimation(forKey: "skeletonPulse")
      boneLayer.opacity = 1
    }
    if sweep {
      sweepLayer.isHidden = false
      if sweepLayer.animation(forKey: "shimmer") == nil {
        let animation = CABasicAnimation(keyPath: "locations")
        animation.fromValue = [-0.6, -0.3, 0.0]
        animation.toValue = [1.0, 1.3, 1.6]
        animation.duration = max(cycleDuration, 0.01)
        animation.repeatCount = .infinity
        animation.isRemovedOnCompletion = false
        sweepLayer.add(animation, forKey: "shimmer")
      }
    } else {
      sweepLayer.isHidden = true
      sweepLayer.removeAnimation(forKey: "shimmer")
    }
  }
}

final class HybridNativeAutoSkeleton: HybridNativeAutoSkeletonSpec {
  typealias AllowedChildrenType = any View

  let view = AutoSkeletonView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var loading = false
  var animating = false
  var shimmer = false
  var cycleDuration: Double = 1.15
  var boneColor: Double = 0
  var highlightColor: Double?

  override init() throws {
    try super.init()
  }

  func afterUpdate() {
    view.loading = loading
    view.animating = animating
    view.shimmer = shimmer
    view.cycleDuration = cycleDuration
    if let rgba = UInt32(exactly: boneColor) {
      view.boneColor = UIColor(rgba: rgba)
    }
    view.highlight = highlightColor.flatMap { UInt32(exactly: $0) }.map { UIColor(rgba: $0) }
      ?? UIColor.white.withAlphaComponent(0.55)
    view.paint()
    view.setNeedsLayout()
  }
}
