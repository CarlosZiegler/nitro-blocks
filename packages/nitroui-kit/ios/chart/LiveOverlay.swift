internal import KitChartCore
internal import QuartzCore
internal import UIKit

/// What a live line draws around its tip, from its props.
struct LiveStyle: Equatable {
  var dot = true
  var pulse = true
  var arrows = false
  /// Parts that take the momentum color.
  var tintBadge = true
  var tintLine = false
  /// `none`, `accent` or `minimal`.
  var badge = "none"
  var badgeTail = true
  var badgeText = ""
  var valueGuide = false
  var referenceValue = Double.nan
  var referenceLabel = ""
  var referenceColor = UIColor.secondaryLabel
  /// `none`, `loading` or `empty`.
  var placeholder = "none"
  var emptyText = ""
  var badgeColor: UIColor?
  var positiveColor = UIColor.systemGreen
  var negativeColor = UIColor.systemRed
  var textColor = UIColor.secondaryLabel
}

/// The layers of a live line's tip and guides. `update` places every one of them from a single
/// core step and the heads `buildLive` returned, inside the caller's transaction with actions off,
/// so the dot, the ring, the arrows and the badge sit exactly where the line ends in every frame.
/// Nothing here runs its own animation.
final class LiveOverlay {
  let layer = CALayer()
  private let guide = CAShapeLayer()
  private let referenceLine = CAShapeLayer()
  private let referenceText = CATextLayer()
  private let placeholderLine = CAShapeLayer()
  private let placeholderMask = CAShapeLayer()
  private let emptyLabel = CATextLayer()
  private var rings: [CAShapeLayer] = []
  private var halos: [CAShapeLayer] = []
  private var cores: [CAShapeLayer] = []
  /// The dot radius each core's path was drawn with.
  private var coreRadii: [CGFloat] = []
  private let chevrons = [CAShapeLayer(), CAShapeLayer()]
  private var chevronDirection = 0
  private let badgeShape = CAShapeLayer()
  private let badgeText = CATextLayer()
  private let scrubLine = CAShapeLayer()
  private let scrubDot = CAShapeLayer()
  private let scrubText = CATextLayer()
  private var badgeWidth: CGFloat = 0
  private var measuredText = ""
  private var scale: CGFloat = 2
  /// The tip's opacity: dims while a finger scrubs.
  private var tipLevel: CGFloat = 1

  private static let font = UIFont.monospacedDigitSystemFont(ofSize: 11, weight: .medium)
  private static let labelFont = UIFont.systemFont(ofSize: 11, weight: .regular)
  static let badgeHeight: CGFloat = 22

  init() {
    layer.actions = LiveOverlay.still
    for shape in [guide, referenceLine, placeholderLine, badgeShape, scrubLine, scrubDot] + chevrons {
      shape.actions = LiveOverlay.still
      shape.fillColor = nil
    }
    for shape in [scrubDot] + chevrons { shape.bounds = .zero }
    for text in [referenceText, emptyLabel, badgeText, scrubText] {
      text.actions = LiveOverlay.still
      text.font = LiveOverlay.font
      text.fontSize = 11
      text.alignmentMode = .center
      text.isWrapped = false
    }
    referenceText.font = LiveOverlay.labelFont
    referenceText.alignmentMode = .left
    emptyLabel.font = LiveOverlay.labelFont
    emptyLabel.fontSize = 13
    guide.lineWidth = 1
    guide.lineDashPattern = [4, 4]
    referenceLine.lineWidth = 1
    referenceLine.lineDashPattern = [6, 4]
    placeholderLine.lineWidth = 2
    placeholderLine.lineCap = .round
    placeholderLine.lineJoin = .round
    placeholderMask.fillRule = .evenOdd
    placeholderMask.actions = LiveOverlay.still
    placeholderLine.mask = placeholderMask
    for chevron in chevrons {
      chevron.lineWidth = 2.5
      chevron.lineCap = .round
      chevron.lineJoin = .round
    }
    scrubLine.lineWidth = 1
    scrubDot.path = UIBezierPath(arcCenter: .zero, radius: 4, startAngle: 0, endAngle: 2 * .pi, clockwise: true).cgPath
    scrubDot.lineWidth = 2
    for sublayer in [guide, referenceLine, referenceText, placeholderLine, emptyLabel] as [CALayer] {
      layer.addSublayer(sublayer)
    }
    for chevron in chevrons { layer.addSublayer(chevron) }
    layer.addSublayer(badgeShape)
    layer.addSublayer(badgeText)
    layer.addSublayer(scrubLine)
    layer.addSublayer(scrubDot)
    layer.addSublayer(scrubText)
  }

  /// No implicit animation on anything the tip moves.
  static let still: [String: CAAction] = [
    "position": NSNull(), "bounds": NSNull(), "path": NSNull(), "opacity": NSNull(), "transform": NSNull(),
    "hidden": NSNull(), "contents": NSNull(), "string": NSNull(), "foregroundColor": NSNull(),
    "fillColor": NSNull(), "strokeColor": NSNull(), "frame": NSNull(), "lineWidth": NSNull(),
  ]

  func setScale(_ value: CGFloat) {
    scale = value
    for text in [referenceText, emptyLabel, badgeText, scrubText] { text.contentsScale = value }
    for shape in [guide, referenceLine, placeholderLine, badgeShape, scrubLine, scrubDot] + chevrons + rings + halos + cores {
      shape.contentsScale = value
    }
  }

  /// Points right of the head the plot keeps free for the badge or the arrows.
  func headInset(_ style: LiveStyle) -> CGFloat {
    if style.badge != "none" {
      measure(style.badgeText)
      return 16 + max(badgeWidth, 44) + 4
    }
    return style.arrows ? 32 : 12
  }

  private func measure(_ text: String) {
    guard text != measuredText else { return }
    measuredText = text
    // Digits are monospaced: the width only changes with the number of characters.
    let template = String(text.map { $0.isNumber ? "0" : $0 })
    badgeWidth = ceil((template as NSString).size(withAttributes: [.font: LiveOverlay.font]).width) + 20
  }

  private func ensureSeries(_ count: Int) {
    while cores.count < count {
      let ring = CAShapeLayer()
      let halo = CAShapeLayer()
      let core = CAShapeLayer()
      for shape in [ring, halo, core] {
        shape.actions = LiveOverlay.still
        shape.contentsScale = scale
        layer.insertSublayer(shape, below: chevrons[0])
      }
      ring.fillColor = nil
      ring.lineWidth = 1.5
      halo.shadowColor = UIColor.black.cgColor
      halo.shadowOpacity = 0.15
      halo.shadowRadius = 3
      halo.shadowOffset = CGSize(width: 0, height: 1)
      rings.append(ring)
      halos.append(halo)
      cores.append(core)
      coreRadii.append(0)
    }
    while cores.count > count {
      rings.removeLast().removeFromSuperlayer()
      halos.removeLast().removeFromSuperlayer()
      cores.removeLast().removeFromSuperlayer()
      coreRadii.removeLast()
    }
  }

  /// Places everything for one frame. `heads` are the tips in view points (nil for a series with
  /// none); `headX` is the head's x in points; `scrub` is the finger's point on the line, if any.
  func update(
    _ frame: KCLiveFrame,
    heads: [CGPoint?],
    colors: [UIColor],
    hidden: [Bool],
    halo: UIColor,
    size: CGSize,
    style: LiveStyle,
    now: Double,
    scrub: CGPoint?,
    scrubColor: UIColor,
    reducedMotion: Bool,
    dt: Double
  ) {
    layer.frame = CGRect(origin: .zero, size: size)
    let single = heads.count == 1
    let dataOpacity = Float(frame.dataOpacity)
    let accent = colors.first ?? .systemBlue
    let tint = CGFloat(frame.tint)
    let momentumColor = tint >= 0 ? style.positiveColor : style.negativeColor
    // The tip dims while a finger scrubs, eased the same at any frame rate.
    let tipTarget: CGFloat = scrub == nil ? 1 : 0.35
    tipLevel += (tipTarget - tipLevel) * CGFloat(1 - pow(0.75, min(max(dt, 0), 0.05) * 60))
    if reducedMotion || abs(tipLevel - tipTarget) < 0.01 { tipLevel = tipTarget }

    // Dots and rings: exactly at each head.
    ensureSeries(heads.count)
    let coreRadius: CGFloat = single ? 3.5 : 3
    let haloRadius: CGFloat = single ? 6.5 : 5
    for (index, head) in heads.enumerated() {
      let shown = style.dot && head != nil && !(index < hidden.count && hidden[index])
      let color = index < colors.count ? colors[index] : accent
      let lineColor = index == 0 && style.tintLine ? LiveOverlay.mix(color, momentumColor, abs(tint)) : color
      cores[index].isHidden = !shown
      halos[index].isHidden = !shown
      rings[index].isHidden = !shown || !style.pulse || frame.pulse < 0 || scrub != nil
      guard shown, let head else { continue }
      if coreRadii[index] != coreRadius {
        // Zero-sized layers with paths centered on their origin: `position` is the dot's center.
        coreRadii[index] = coreRadius
        cores[index].path = UIBezierPath(arcCenter: .zero, radius: coreRadius, startAngle: 0, endAngle: 2 * .pi, clockwise: true).cgPath
        let haloPath = UIBezierPath(arcCenter: .zero, radius: haloRadius, startAngle: 0, endAngle: 2 * .pi, clockwise: true).cgPath
        halos[index].path = haloPath
        halos[index].shadowPath = haloPath
      }
      cores[index].fillColor = lineColor.cgColor
      halos[index].fillColor = halo.withAlphaComponent(0.95).cgColor
      cores[index].position = head
      halos[index].position = head
      cores[index].opacity = Float(tipLevel) * dataOpacity
      halos[index].opacity = Float(tipLevel) * dataOpacity
      if !rings[index].isHidden {
        let progress = CGFloat(frame.pulse)
        let radius = single ? 9 + 12 * progress : 9 + 10 * progress
        rings[index].path = UIBezierPath(arcCenter: head, radius: radius, startAngle: 0, endAngle: 2 * .pi, clockwise: true).cgPath
        rings[index].strokeColor = lineColor.cgColor
        rings[index].opacity = Float((single ? 0.35 : 0.3) * (1 - progress)) * dataOpacity
      }
    }

    let head = heads.first.flatMap { $0 }
    let solo = single && head != nil
    guide.opacity = dataOpacity
    referenceLine.opacity = frame.hasHead == 0 ? 0 : dataOpacity
    referenceText.opacity = referenceLine.opacity

    // The dashed guide at the head's value.
    if solo, style.valueGuide, let head {
      let path = CGMutablePath()
      let y = (head.y * scale).rounded() / scale + 0.5 / scale
      path.move(to: CGPoint(x: 0, y: y))
      path.addLine(to: CGPoint(x: head.x, y: y))
      guide.path = path
      guide.strokeColor = accent.withAlphaComponent(0.4).cgColor
      guide.isHidden = false
    } else {
      guide.isHidden = true
    }

    // The reference line and its label.
    if style.referenceValue.isFinite, frame.max > frame.min {
      let unit = ChartSamples.unitY(style.referenceValue, min: frame.min, max: frame.max)
      let y = CGFloat(unit) * size.height
      let visible = unit >= 0 && unit <= 1
      referenceLine.isHidden = !visible
      referenceText.isHidden = !visible || style.referenceLabel.isEmpty
      if visible {
        let path = CGMutablePath()
        path.move(to: CGPoint(x: 0, y: y))
        path.addLine(to: CGPoint(x: size.width, y: y))
        referenceLine.path = path
        referenceLine.strokeColor = style.referenceColor.withAlphaComponent(0.6).cgColor
        if referenceText.string as? String != style.referenceLabel { referenceText.string = style.referenceLabel }
        referenceText.foregroundColor = style.referenceColor.cgColor
        let above = y > 16
        referenceText.frame = CGRect(x: 4, y: above ? y - 15 : y + 2, width: max(size.width / 2, 1), height: 14)
      }
    } else {
      referenceLine.isHidden = true
      referenceText.isHidden = true
    }

    // Momentum arrows: one direction at a time, a wave running outward from the dot.
    let arrowLevel = max(frame.arrowUp, frame.arrowDown)
    if solo, style.arrows, arrowLevel > 0.005, let head {
      let direction = frame.arrowUp >= frame.arrowDown ? 1 : -1
      for (index, chevron) in chevrons.enumerated() {
        if chevronDirection != direction || chevron.path == nil {
          chevron.path = LiveOverlay.chevronPath(up: direction > 0)
        }
        let level = CGFloat(arrowLevel) * CGFloat(index == 0 ? frame.chevron0 : frame.chevron1) * tipLevel
        // The first chevron sits nearest the dot's side the motion comes from.
        let offset: CGFloat = (index == 0 ? 4 : -4) * CGFloat(direction)
        chevron.position = CGPoint(x: head.x + 19, y: head.y + offset)
        chevron.strokeColor = style.textColor.withAlphaComponent(0.55).cgColor
        chevron.opacity = Float(level) * dataOpacity
        chevron.isHidden = false
      }
      chevronDirection = direction
    } else {
      for chevron in chevrons { chevron.isHidden = true }
    }

    // The badge: a pill at a fixed x right of the dot, its tail pointing at the head.
    if solo, style.badge != "none", frame.badge.isFinite, let head, !style.badgeText.isEmpty {
      measure(style.badgeText)
      let width = max(badgeWidth, 44)
      let height = LiveOverlay.badgeHeight
      let badgeY = CGFloat(ChartSamples.unitY(frame.badge, min: frame.min, max: frame.max)) * size.height
      let centerY = min(max(badgeY, height / 2), size.height - height / 2)
      let left = head.x + 16
      let pill = CGRect(x: left, y: centerY - height / 2, width: width, height: height)
      let path = CGMutablePath()
      path.addRoundedRect(in: pill, cornerWidth: height / 2, cornerHeight: height / 2)
      if style.badgeTail {
        // A tail from the pill's left edge to just right of the dot's halo.
        let tip = CGPoint(x: head.x + 8, y: min(max(head.y, pill.minY + 4), pill.maxY - 4))
        path.move(to: CGPoint(x: left + 6, y: centerY - 5))
        path.addQuadCurve(to: tip, control: CGPoint(x: left, y: centerY - 2))
        path.addQuadCurve(to: CGPoint(x: left + 6, y: centerY + 5), control: CGPoint(x: left, y: centerY + 2))
        path.closeSubpath()
      }
      let base = style.badgeColor ?? accent
      let fill = style.tintBadge ? LiveOverlay.mix(base, momentumColor, abs(tint)) : base
      badgeShape.path = path
      if style.badge == "minimal" {
        badgeShape.fillColor = halo.cgColor
        badgeShape.strokeColor = fill.withAlphaComponent(0.5).cgColor
        badgeShape.lineWidth = 1
        badgeText.foregroundColor = style.textColor.cgColor
      } else {
        badgeShape.fillColor = fill.cgColor
        badgeShape.strokeColor = nil
        badgeText.foregroundColor = LiveOverlay.ink(on: fill).cgColor
      }
      if badgeText.string as? String != style.badgeText { badgeText.string = style.badgeText }
      badgeText.frame = CGRect(x: left, y: centerY - 7, width: width, height: 14)
      badgeShape.opacity = Float(tipLevel) * dataOpacity
      badgeText.opacity = badgeShape.opacity
      badgeShape.isHidden = false
      badgeText.isHidden = false
    } else {
      badgeShape.isHidden = true
      badgeText.isHidden = true
    }

    // The scrub crosshair, its dot on the line and the label that follows it.
    if let scrub {
      let path = CGMutablePath()
      path.move(to: CGPoint(x: scrub.x, y: 0))
      path.addLine(to: CGPoint(x: scrub.x, y: size.height))
      scrubLine.path = path
      scrubLine.strokeColor = scrubColor.withAlphaComponent(0.5).cgColor
      scrubDot.position = scrub
      scrubDot.fillColor = accent.cgColor
      scrubDot.strokeColor = halo.cgColor
      let text = scrubText.string as? String ?? ""
      let width = ceil((text as NSString).size(withAttributes: [.font: LiveOverlay.font]).width) + 12
      let x = min(max(scrub.x - width / 2, 0), max(size.width - width, 0))
      scrubText.frame = CGRect(x: x, y: -18, width: width, height: 14)
      scrubText.foregroundColor = style.textColor.cgColor
      for sublayer in [scrubLine, scrubDot, scrubText] as [CALayer] { sublayer.isHidden = false }
      scrubText.isHidden = text.isEmpty
    } else {
      for sublayer in [scrubLine, scrubDot, scrubText] as [CALayer] { sublayer.isHidden = true }
    }

    updatePlaceholder(style, size: size, now: now, reducedMotion: reducedMotion, hasHead: frame.hasHead != 0, dataOpacity: dataOpacity)
  }

  /// The scrub label, formatted in JavaScript.
  func setScrubLabel(_ text: String) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    scrubText.string = text
    CATransaction.commit()
  }

  /// Builds the placeholder line at a time, in view points (from the core).
  var placeholderPath: ((Double) -> CGPath?)?

  /// The loading wave (breathing) or the empty line with a gap around its text.
  private func updatePlaceholder(_ style: LiveStyle, size: CGSize, now: Double, reducedMotion: Bool, hasHead: Bool, dataOpacity: Float) {
    let revealing = hasHead && dataOpacity < 1
    guard revealing || (!hasHead && style.placeholder != "none"), let make = placeholderPath else {
      placeholderLine.isHidden = true
      emptyLabel.isHidden = true
      return
    }
    let loading = revealing || style.placeholder == "loading"
    let time = loading && !reducedMotion ? now : 0
    placeholderLine.frame = CGRect(origin: .zero, size: size)
    placeholderLine.path = make(time)
    placeholderLine.strokeColor = style.textColor.cgColor
    let breathing = loading && !reducedMotion ? 0.22 + 0.12 * sin(now * 2.4) : 0.22
    placeholderLine.opacity = Float(breathing) * (revealing ? 1 - dataOpacity : 1)
    placeholderLine.isHidden = false
    let mask = CGMutablePath()
    mask.addRect(CGRect(origin: .zero, size: size))
    if !loading, !style.emptyText.isEmpty {
      let width = ceil((style.emptyText as NSString).size(withAttributes: [.font: LiveOverlay.labelFont.withSize(13)]).width)
      let gap = CGRect(x: (size.width - width) / 2 - 10, y: size.height / 2 - 12, width: width + 20, height: 24)
      mask.addRect(gap)
      if emptyLabel.string as? String != style.emptyText { emptyLabel.string = style.emptyText }
      emptyLabel.foregroundColor = style.textColor.cgColor
      emptyLabel.frame = CGRect(x: gap.minX, y: size.height / 2 - 8, width: gap.width, height: 18)
      emptyLabel.isHidden = false
    } else {
      emptyLabel.isHidden = true
    }
    placeholderMask.frame = CGRect(origin: .zero, size: size)
    placeholderMask.path = mask
  }

  /// The presented dot and ring centers of a visible series, in view points.
  func probe(series: Int) -> (dot: CGPoint, ring: CGPoint?)? {
    guard cores.indices.contains(series) else { return nil }
    let core = cores[series]
    guard !(core.presentation() ?? core).isHidden else { return nil }
    let dot = core.presentation()?.position ?? core.position
    let ringLayer = rings[series].presentation() ?? rings[series]
    let ring = ringLayer.isHidden ? nil : ringLayer.path?.boundingBoxOfPath
    return (dot, ring.map { CGPoint(x: $0.midX, y: $0.midY) })
  }

  private static func chevronPath(up: Bool) -> CGPath {
    let path = CGMutablePath()
    let rise: CGFloat = up ? -1.75 : 1.75
    path.move(to: CGPoint(x: -5, y: -rise))
    path.addLine(to: CGPoint(x: 0, y: rise))
    path.addLine(to: CGPoint(x: 5, y: -rise))
    return path
  }

  static func mix(_ from: UIColor, _ to: UIColor, _ amount: CGFloat) -> UIColor {
    guard amount > 0 else { return from }
    var a = (r: CGFloat(0), g: CGFloat(0), b: CGFloat(0), a: CGFloat(0))
    var b = a
    from.getRed(&a.r, green: &a.g, blue: &a.b, alpha: &a.a)
    to.getRed(&b.r, green: &b.g, blue: &b.b, alpha: &b.a)
    let t = min(max(amount, 0), 1)
    return UIColor(red: a.r + (b.r - a.r) * t, green: a.g + (b.g - a.g) * t, blue: a.b + (b.b - a.b) * t, alpha: a.a + (b.a - a.a) * t)
  }

  /// White or near-black text, whichever reads better on `fill`.
  private static func ink(on fill: UIColor) -> UIColor {
    var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
    fill.getRed(&r, green: &g, blue: &b, alpha: &a)
    let luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
    return luminance > 0.6 ? UIColor(white: 0.08, alpha: 1) : .white
  }
}
