internal import UIKit

/// The text of a page: month title, weekday row, day numbers, subtitles, dots and rings.
/// Redrawn only when content or selection changes, never per animation frame.
private final class PageTextView: UIView {
  weak var page: CalendarPageView?

  override init(frame: CGRect) {
    super.init(frame: frame)
    isOpaque = false
    isUserInteractionEnabled = false
    contentMode = .redraw
  }

  required init?(coder: NSCoder) { nil }

  override func draw(_ rect: CGRect) {
    page?.drawText(in: rect)
  }
}

/// A day cell for VoiceOver, Switch Control and Full Keyboard Access, with its grid position.
private final class DayElement: UIAccessibilityElement, UIAccessibilityContainerDataTableCell {
  let day: CivilDay
  let row: Int
  let column: Int
  weak var page: CalendarPageView?

  init(container: CalendarPageView, day: CivilDay, row: Int, column: Int) {
    self.day = day
    self.row = row
    self.column = column
    page = container
    super.init(accessibilityContainer: container)
  }

  override var accessibilityLabel: String? {
    get { page?.model?.spokenLabel(day) }
    set {}
  }

  override var accessibilityTraits: UIAccessibilityTraits {
    get {
      guard let model = page?.model else { return .button }
      var traits: UIAccessibilityTraits = .button
      if model.role(day) != .none { traits.insert(.selected) }
      if model.availability(day) != .available { traits.insert(.notEnabled) }
      return traits
    }
    set {}
  }

  override var accessibilityFrameInContainerSpace: CGRect {
    get { page?.cellFrame(row: row, column: column) ?? .zero }
    set {}
  }

  override func accessibilityActivate() -> Bool {
    guard let page, page.model?.availability(day) == .available else { return false }
    page.onActivate?(day, "accessibility")
    return true
  }

  func accessibilityRowRange() -> NSRange { NSRange(location: row, length: 1) }
  func accessibilityColumnRange() -> NSRange { NSRange(location: column, length: 1) }
}

/// One month or week of the grid. Selection shapes are Core Animation layers that animate on
/// their own; the band follows `model.bandProgress`, which the host's spring moves.
final class CalendarPageView: UIView, UIAccessibilityContainerDataTable {
  weak var model: CalendarModel?
  var onActivate: ((CivilDay, String) -> Void)?
  private(set) var page: CalendarPage?

  private let selectionLayer = CALayer()
  private let textView = PageTextView()
  private var endpointLayers: [CivilDay: CAShapeLayer] = [:]
  private var bandLayers: [CAShapeLayer] = []
  private var dayElements: [DayElement]?
  private var titleElement: UIAccessibilityElement?

  override init(frame: CGRect) {
    super.init(frame: frame)
    layer.addSublayer(selectionLayer)
    textView.page = self
    addSubview(textView)
    isAccessibilityElement = false
    accessibilityContainerType = .dataTable
    addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tapped(_:))))
  }

  required init?(coder: NSCoder) { nil }

  // MARK: Geometry

  private var scale: CGFloat { model?.scale(traitCollection) ?? 1 }
  private var rtl: Bool { effectiveUserInterfaceLayoutDirection == .rightToLeft }

  private var gridTop: CGFloat {
    guard let model else { return 0 }
    return (model.pageHasTitle ? model.titleHeight(scale) : 0) + (model.pageHasWeekdays ? model.weekdayRowHeight(scale) : 0)
  }

  private var columnWidth: CGFloat { bounds.width / 7 }

  func cellFrame(row: Int, column: Int) -> CGRect {
    let rowHeight = model?.rowHeight(scale) ?? 46
    let visual = rtl ? 6 - column : column
    return CGRect(x: CGFloat(visual) * columnWidth, y: gridTop + CGFloat(row) * rowHeight, width: columnWidth, height: rowHeight)
  }

  private func position(of day: CivilDay) -> (row: Int, column: Int)? {
    guard let page, page.contains(day) else { return nil }
    let offset = day.number - page.gridStart.number
    return (offset / 7, offset % 7)
  }

  /// The endpoint shape: a circle, or a tall capsule when rows carry subtitles.
  private func shapeSize() -> CGSize {
    guard let model else { return CGSize(width: 40, height: 40) }
    let side = min(columnWidth, 46 * scale) - 4
    return model.showsSubtitles ? CGSize(width: side, height: model.rowHeight(scale) - 6) : CGSize(width: side, height: side)
  }

  private func day(at point: CGPoint) -> CivilDay? {
    guard let page, let model, point.y >= gridTop, columnWidth > 0 else { return nil }
    let row = Int((point.y - gridTop) / model.rowHeight(scale))
    var column = Int(point.x / columnWidth)
    if rtl { column = 6 - column }
    guard (0..<page.rows).contains(row), (0..<7).contains(column) else { return nil }
    let day = page.gridStart.adding(row * 7 + column)
    return page.contains(day) ? day : nil
  }

  @objc private func tapped(_ gesture: UITapGestureRecognizer) {
    guard let day = day(at: gesture.location(in: self)), model?.availability(day) == .available else { return }
    onActivate?(day, "touch")
  }

  // MARK: Content

  func configure(page: CalendarPage, animated: Bool) {
    let changed = self.page != page
    self.page = page
    if changed {
      dayElements = nil
      titleElement = nil
      for layer in endpointLayers.values { layer.removeFromSuperlayer() }
      endpointLayers.removeAll()
    }
    updateSelection(animated: animated && !changed)
    textView.setNeedsDisplay()
  }

  func contentChanged() {
    textView.setNeedsDisplay()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    selectionLayer.frame = bounds
    textView.frame = bounds
    updateSelection(animated: false)
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    setNeedsLayout()
    textView.setNeedsDisplay()
  }

  // MARK: Selection layers

  func updateSelection(animated: Bool) {
    guard let page, let model, bounds.width > 0 else { return }
    let size = shapeSize()
    var wanted = Set<CivilDay>()
    var day = page.first
    while day <= page.last {
      if model.hasEndpoint(day) { wanted.insert(day) }
      day = day.adding(1)
    }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    for (day, layer) in endpointLayers where !wanted.contains(day) {
      endpointLayers[day] = nil
      remove(layer, animated: animated)
    }
    for day in wanted {
      guard let cell = position(of: day) else { continue }
      let frame = cellFrame(row: cell.row, column: cell.column)
      let layer: CAShapeLayer
      if let existing = endpointLayers[day] {
        layer = existing
      } else {
        layer = CAShapeLayer()
        endpointLayers[day] = layer
        selectionLayer.addSublayer(layer)
        if animated { appear(layer) }
      }
      layer.bounds = CGRect(origin: .zero, size: size)
      layer.position = CGPoint(x: frame.midX, y: frame.midY)
      layer.path = UIBezierPath(roundedRect: layer.bounds, cornerRadius: size.width / 2).cgPath
      layer.fillColor = model.accent.resolvedColor(with: traitCollection).cgColor
    }
    CATransaction.commit()
    updateBand()
  }

  private func appear(_ layer: CAShapeLayer) {
    guard let model else { return }
    let fade = CABasicAnimation(keyPath: "opacity")
    fade.fromValue = 0
    fade.toValue = 1
    if model.reducedMotion {
      fade.duration = 0.15
      layer.add(fade, forKey: "appear")
      return
    }
    fade.duration = 0.12
    let spring = CASpringAnimation(keyPath: "transform.scale")
    let response = max(model.springDuration, 0.05)
    spring.mass = 1
    spring.stiffness = pow(2 * .pi / response, 2)
    spring.damping = 4 * .pi * model.springDamping / response
    spring.fromValue = 0.6
    spring.toValue = 1
    spring.duration = spring.settlingDuration
    layer.add(spring, forKey: "scale")
    layer.add(fade, forKey: "appear")
  }

  /// Exits are quicker than entrances and never bounce.
  private func remove(_ layer: CAShapeLayer, animated: Bool) {
    guard animated, let model else {
      layer.removeFromSuperlayer()
      return
    }
    CATransaction.begin()
    CATransaction.setCompletionBlock { layer.removeFromSuperlayer() }
    let fade = CABasicAnimation(keyPath: "opacity")
    fade.fromValue = layer.presentation()?.opacity ?? 1
    fade.toValue = 0
    fade.duration = model.reducedMotion ? 0.12 : 0.15
    fade.timingFunction = CAMediaTimingFunction(name: .easeIn)
    fade.fillMode = .forwards
    fade.isRemovedOnCompletion = false
    layer.add(fade, forKey: "disappear")
    if !model.reducedMotion {
      let shrink = CABasicAnimation(keyPath: "transform.scale")
      shrink.toValue = 0.85
      shrink.duration = fade.duration
      shrink.timingFunction = fade.timingFunction
      shrink.fillMode = .forwards
      shrink.isRemovedOnCompletion = false
      layer.add(shrink, forKey: "shrink")
    }
    CATransaction.commit()
  }

  /// Lays the range band out up to `model.bandProgress` days past the start, row by row.
  func updateBand() {
    guard let page, let model else { return }
    var segments: [CGRect] = []
    if model.mode == "range", let start = model.rangeStart, let end = model.rangeEnd, end > start, model.bandProgress > 0 {
      let nights = CGFloat(end.number - start.number)
      let reach = min(model.bandProgress, nights)
      let height = shapeSize().height
      let first = max(page.first, start)
      let last = min(page.last, end)
      if first <= last {
        var day = first
        while day <= last {
          guard let position = position(of: day) else { break }
          let rowEnd = min(last, page.gridStart.adding(position.row * 7 + 6))
          // Offsets from the start of the first and last day of this row inside the range.
          let firstOffset = CGFloat(day.number - start.number)
          let low = max(firstOffset - 0.5, 0)
          let high = min(CGFloat(rowEnd.number - start.number) + 0.5, nights, reach)
          if high > low {
            let frame = cellFrame(row: position.row, column: 0)
            let x0 = CGFloat(position.column) * columnWidth + (low - firstOffset + 0.5) * columnWidth
            let x1 = x0 + (high - low) * columnWidth
            let minX = rtl ? bounds.width - x1 : x0
            segments.append(CGRect(x: minX, y: frame.midY - height / 2, width: x1 - x0, height: height))
          }
          day = rowEnd.adding(1)
        }
      }
    }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    while bandLayers.count < segments.count {
      let layer = CAShapeLayer()
      selectionLayer.insertSublayer(layer, at: 0)
      bandLayers.append(layer)
    }
    let color = model.range.resolvedColor(with: traitCollection).cgColor
    for (index, layer) in bandLayers.enumerated() {
      guard index < segments.count else {
        layer.isHidden = true
        continue
      }
      let rect = segments[index]
      layer.isHidden = false
      layer.fillColor = color
      layer.opacity = Float(model.bandAlpha)
      layer.path = UIBezierPath(roundedRect: rect, cornerRadius: rect.height / 2).cgPath
    }
    CATransaction.commit()
  }

  // MARK: Text

  fileprivate func drawText(in rect: CGRect) {
    guard let page, let model else { return }
    let scale = scale
    let traits = traitCollection
    let resolve = { (color: UIColor) in color.resolvedColor(with: traits) }
    let numberFont = UIFontMetrics(forTextStyle: .body).scaledFont(for: .systemFont(ofSize: model.baseFontSize), maximumPointSize: model.baseFontSize * 1.6, compatibleWith: traits)
    let strongFont = UIFontMetrics(forTextStyle: .body).scaledFont(for: .systemFont(ofSize: model.baseFontSize, weight: .semibold), maximumPointSize: model.baseFontSize * 1.6, compatibleWith: traits)
    let captionFont = UIFont.systemFont(ofSize: 11 * scale, weight: .medium)
    let weekdayFont = UIFont.systemFont(ofSize: 13 * scale, weight: .medium)
    var top: CGFloat = 0
    if model.pageHasTitle, let month = page.month {
      let titleFont = UIFont.systemFont(ofSize: 20 * scale, weight: .semibold)
      let title = model.title(of: month) as NSString
      let attributes: [NSAttributedString.Key: Any] = [.font: titleFont, .foregroundColor: resolve(model.foreground)]
      let size = title.size(withAttributes: attributes)
      let height = model.titleHeight(scale)
      let x = rtl ? bounds.width - 16 - size.width : 16
      title.draw(at: CGPoint(x: x, y: (height - size.height) / 2), withAttributes: attributes)
      top += height
    }
    if model.pageHasWeekdays {
      drawWeekdays(model: model, font: weekdayFont, color: resolve(model.muted), top: top, height: model.weekdayRowHeight(scale), width: bounds.width, rtl: rtl)
    }
    let shape = shapeSize()
    let context = UIGraphicsGetCurrentContext()
    var day = page.first
    while day <= page.last {
      defer { day = day.adding(1) }
      guard let cell = position(of: day) else { continue }
      let frame = cellFrame(row: cell.row, column: cell.column)
      guard frame.intersects(rect) else { continue }
      let role = model.role(day)
      let availability = model.availability(day)
      let endpoint = model.hasEndpoint(day)
      let isToday = day == model.today
      var color = resolve(model.foreground)
      var font = numberFont
      if endpoint {
        color = resolve(model.accentForeground)
        font = strongFont
      } else if availability == .disabled {
        color = resolve(model.muted).withAlphaComponent(0.45)
      } else if availability == .unavailable || model.cannotEnd(day) {
        color = resolve(model.muted)
      } else if role == .inside {
        color = resolve(model.rangeForeground)
      } else if isToday {
        color = resolve(model.todayColor)
        font = strongFont
      }
      let mark = model.marks[day]
      let hasSubtitle = model.showsSubtitles && !(mark?.subtitle.isEmpty ?? true)
      let number = (model.numberFormatter.string(from: NSNumber(value: day.parts.day)) ?? "\(day.parts.day)") as NSString
      let attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
      let size = number.size(withAttributes: attributes)
      let centerY = model.showsSubtitles ? frame.midY - 7 * scale : frame.midY
      let origin = CGPoint(x: frame.midX - size.width / 2, y: centerY - size.height / 2)
      number.draw(at: origin, withAttributes: attributes)
      if availability == .unavailable, let context {
        context.setStrokeColor(color.cgColor)
        context.setLineWidth(1)
        context.move(to: CGPoint(x: origin.x - 2, y: centerY))
        context.addLine(to: CGPoint(x: origin.x + size.width + 2, y: centerY))
        context.strokePath()
      }
      if hasSubtitle, let mark {
        let subtitle = mark.subtitle as NSString
        let subtitleColor = endpoint ? resolve(model.accentForeground) : resolve(mark.subtitleColor ?? model.muted)
        let subtitleAttributes: [NSAttributedString.Key: Any] = [.font: captionFont, .foregroundColor: subtitleColor]
        let subtitleSize = subtitle.size(withAttributes: subtitleAttributes)
        subtitle.draw(at: CGPoint(x: frame.midX - subtitleSize.width / 2, y: frame.midY + 3 * scale), withAttributes: subtitleAttributes)
      }
      if let dots = mark?.dots, !dots.isEmpty, let context {
        let radius = 2 * scale
        let gap = 3 * scale
        let width = CGFloat(dots.count) * radius * 2 + CGFloat(dots.count - 1) * gap
        let y = hasSubtitle ? frame.midY + 20 * scale : centerY + size.height / 2 + 3 * scale
        for (index, dot) in dots.enumerated() {
          let x = frame.midX - width / 2 + CGFloat(index) * (radius * 2 + gap)
          context.setFillColor((endpoint ? resolve(model.accentForeground) : resolve(dot)).cgColor)
          context.fillEllipse(in: CGRect(x: x, y: y, width: radius * 2, height: radius * 2))
        }
      }
      let ring = CGRect(x: frame.midX - shape.width / 2, y: frame.midY - shape.height / 2, width: shape.width, height: shape.height)
      if isToday, !endpoint, let context {
        context.setStrokeColor(resolve(model.todayColor).cgColor)
        context.setLineWidth(1.5)
        context.addPath(UIBezierPath(roundedRect: ring.insetBy(dx: 0.75, dy: 0.75), cornerRadius: shape.width / 2).cgPath)
        context.strokePath()
      }
      if model.keyboardDay == day, let context {
        context.setStrokeColor(resolve(model.accent).cgColor)
        context.setLineWidth(2)
        context.addPath(UIBezierPath(roundedRect: ring.insetBy(dx: -3, dy: -3), cornerRadius: shape.width / 2 + 3).cgPath)
        context.strokePath()
      }
    }
  }

  // MARK: Accessibility

  private func elements() -> [DayElement] {
    if let dayElements { return dayElements }
    guard let page else { return [] }
    var built: [DayElement] = []
    var day = page.first
    while day <= page.last {
      if let cell = position(of: day) {
        built.append(DayElement(container: self, day: day, row: cell.row, column: cell.column))
      }
      day = day.adding(1)
    }
    dayElements = built
    return built
  }

  override var accessibilityElements: [Any]? {
    get {
      var items: [Any] = []
      if let model, model.pageHasTitle, let month = page?.month {
        let title = titleElement ?? UIAccessibilityElement(accessibilityContainer: self)
        title.accessibilityLabel = model.title(of: month)
        title.accessibilityTraits = .header
        title.accessibilityFrameInContainerSpace = CGRect(x: 0, y: 0, width: bounds.width, height: model.titleHeight(scale))
        titleElement = title
        items.append(title)
      }
      items.append(contentsOf: elements())
      return items
    }
    set {}
  }

  override var accessibilityLabel: String? {
    get { page?.month.flatMap { model?.title(of: $0) } }
    set {}
  }

  func accessibilityDataTableCellElement(forRow row: Int, column: Int) -> (any UIAccessibilityContainerDataTableCell)? {
    elements().first { $0.row == row && $0.column == column }
  }

  func accessibilityRowCount() -> Int { page?.rows ?? 0 }
  func accessibilityColumnCount() -> Int { 7 }

  func element(for day: CivilDay) -> Any? {
    elements().first { $0.day == day }
  }
}

/// The seven weekday symbols, from the first weekday, mirrored in right-to-left layouts.
func drawWeekdays(model: CalendarModel, font: UIFont, color: UIColor, top: CGFloat, height: CGFloat, width: CGFloat, rtl: Bool) {
  guard model.weekdaySymbols.count == 7 else { return }
  let column = width / 7
  let attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
  for index in 0..<7 {
    let symbol = model.weekdaySymbols[(model.firstWeekday + index) % 7] as NSString
    let size = symbol.size(withAttributes: attributes)
    let visual = rtl ? 6 - index : index
    symbol.draw(at: CGPoint(x: CGFloat(visual) * column + (column - size.width) / 2, y: top + (height - size.height) / 2), withAttributes: attributes)
  }
}

/// The weekday row pinned above the months list.
final class WeekdayHeaderView: UIView {
  weak var model: CalendarModel?

  override init(frame: CGRect) {
    super.init(frame: frame)
    contentMode = .redraw
    isAccessibilityElement = false
    accessibilityElementsHidden = true
  }

  required init?(coder: NSCoder) { nil }

  override func draw(_ rect: CGRect) {
    guard let model else { return }
    let traits = traitCollection
    model.surface.resolvedColor(with: traits).setFill()
    UIRectFill(bounds)
    let scale = model.scale(traits)
    drawWeekdays(
      model: model, font: .systemFont(ofSize: 13 * scale, weight: .medium), color: model.muted.resolvedColor(with: traits),
      top: 0, height: bounds.height, width: bounds.width, rtl: effectiveUserInterfaceLayoutDirection == .rightToLeft
    )
    model.separator.resolvedColor(with: traits).setFill()
    UIRectFill(CGRect(x: 0, y: bounds.height - 1 / max(window?.screen.scale ?? 2, 1), width: bounds.width, height: 1 / max(window?.screen.scale ?? 2, 1)))
  }
}
