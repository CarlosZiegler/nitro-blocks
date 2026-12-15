internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

private final class CalendarPageCell: UICollectionViewCell {
  let pageView = CalendarPageView()

  override init(frame: CGRect) {
    super.init(frame: frame)
    contentView.addSubview(pageView)
  }

  required init?(coder: NSCoder) { nil }

  override func layoutSubviews() {
    super.layoutSubviews()
    pageView.frame = contentView.bounds
  }
}

/// A damped spring on one number, stepped by a display link. Retargeting keeps the velocity, so
/// a selection that changes mid-flight bends instead of restarting.
private struct Spring {
  var value: CGFloat = 0
  var velocity: CGFloat = 0
  var target: CGFloat = 0

  mutating func step(_ elapsed: CGFloat, response: CGFloat, damping: CGFloat) -> Bool {
    let stiffness = pow(2 * .pi / max(response, 0.05), 2)
    let friction = 4 * .pi * damping / max(response, 0.05)
    var remaining = min(elapsed, 0.1)
    while remaining > 0 {
      let dt = min(remaining, 1.0 / 240)
      let force = -stiffness * (value - target) - friction * velocity
      velocity += force * dt
      value += velocity * dt
      remaining -= dt
    }
    let settled = abs(value - target) < 0.001 && abs(velocity) < 0.01
    if settled {
      value = target
      velocity = 0
    }
    return settled
  }
}

/// The grid view: an optional pinned weekday row above a collection of pages.
final class CalendarGridView: UIView, UICollectionViewDataSource, UICollectionViewDelegateFlowLayout {
  let model = CalendarModel()
  let header = WeekdayHeaderView()
  private let flow = UICollectionViewFlowLayout()
  private lazy var collection = UICollectionView(frame: .zero, collectionViewLayout: flow)

  var onSelect: ((CivilDay, String) -> Void)?
  var onWindow: ((CivilDay, CivilDay) -> Void)?
  var onPage: ((CivilDay) -> Void)?

  /// Index 0 is this page start; months count from its month, weeks from its first day.
  private var base = CivilDay(number: 0)
  private(set) var pageCount = 0
  private var pendingAnchor: (day: CivilDay, animated: Bool)?
  private var reportedWindow: (CivilDay, CivilDay)?
  private var reportedPage: CivilDay?
  private var configuredLayout: CalendarLayoutMode?

  private var band = Spring()
  private var link: CADisplayLink?
  private var lastTick: CFTimeInterval = 0

  override init(frame: CGRect) {
    super.init(frame: frame)
    header.model = model
    collection.backgroundColor = .clear
    collection.dataSource = self
    collection.delegate = self
    collection.showsVerticalScrollIndicator = false
    collection.showsHorizontalScrollIndicator = false
    collection.contentInsetAdjustmentBehavior = .never
    collection.register(CalendarPageCell.self, forCellWithReuseIdentifier: "page")
    flow.minimumLineSpacing = 0
    flow.minimumInteritemSpacing = 0
    addSubview(collection)
    addSubview(header)
    accessibilityContainerType = .semanticGroup
  }

  required init?(coder: NSCoder) { nil }

  override var canBecomeFirstResponder: Bool { true }

  // MARK: Pages

  private var scale: CGFloat { model.scale(traitCollection) }

  func page(at index: Int) -> CalendarPage {
    switch model.layout {
    case .week: model.page(week: base.adding(index * 7))
    case .months, .paged: model.page(month: CivilMonthIndex(index: CivilMonthIndex(base).index + index))
    }
  }

  func index(of day: CivilDay) -> Int {
    switch model.layout {
    case .week: Int(floor(Double(day.startOfWeek(model.firstWeekday).number - base.number) / 7))
    case .months, .paged: CivilMonthIndex(day).index - CivilMonthIndex(base).index
    }
  }

  /// Rebuilds the page range around `anchor` when the layout, bounds or week start changed.
  func reloadPages(anchor: CivilDay) {
    let layout = model.layout
    switch layout {
    case .week:
      let lower = (model.minimum ?? anchor.adding(-7 * 5200)).startOfWeek(model.firstWeekday)
      let upper = (model.maximum ?? anchor.adding(7 * 5200)).startOfWeek(model.firstWeekday)
      base = lower
      pageCount = max(1, (upper.number - lower.number) / 7 + 1)
    case .months, .paged:
      let lower = model.minimum.map { CivilMonthIndex($0) } ?? CivilMonthIndex(index: CivilMonthIndex(anchor).index - 1200)
      let upper = model.maximum.map { CivilMonthIndex($0) } ?? CivilMonthIndex(index: CivilMonthIndex(anchor).index + 1200)
      base = lower.first
      pageCount = max(1, upper.index - lower.index + 1)
    }
    if configuredLayout != layout {
      configuredLayout = layout
      flow.scrollDirection = layout == .months ? .vertical : .horizontal
      collection.isPagingEnabled = layout != .months
      collection.alwaysBounceVertical = layout == .months
    }
    header.isHidden = layout != .months || !model.showsWeekdays
    collection.reloadData()
    flow.invalidateLayout()
    pendingAnchor = (anchor, false)
    setNeedsLayout()
  }

  func show(_ day: CivilDay, animated: Bool) {
    let target = index(of: day)
    if target < 0 || target >= pageCount {
      reloadPages(anchor: day)
      return
    }
    pendingAnchor = (day, animated)
    setNeedsLayout()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let headerHeight = model.layout == .months && model.showsWeekdays ? model.weekdayRowHeight(scale) : 0
    header.frame = CGRect(x: 0, y: 0, width: bounds.width, height: headerHeight)
    let frame = CGRect(x: 0, y: headerHeight, width: bounds.width, height: max(0, bounds.height - headerHeight))
    if collection.frame != frame {
      collection.frame = frame
      flow.invalidateLayout()
      header.setNeedsDisplay()
    }
    guard let anchor = pendingAnchor, collection.bounds.width > 0, collection.bounds.height > 0 else { return }
    pendingAnchor = nil
    collection.layoutIfNeeded()
    let target = min(max(index(of: anchor.day), 0), pageCount - 1)
    collection.scrollToItem(
      at: IndexPath(item: target, section: 0),
      at: model.layout == .months ? .top : .centeredHorizontally,
      animated: anchor.animated
    )
    if !anchor.animated {
      reportedPage = page(at: target).first
      reportWindow()
    }
  }

  func refreshVisible(animated: Bool) {
    for case let cell as CalendarPageCell in collection.visibleCells {
      if let page = cell.pageView.page { cell.pageView.configure(page: page, animated: animated) }
    }
    header.setNeedsDisplay()
  }

  func refreshText() {
    for case let cell as CalendarPageCell in collection.visibleCells { cell.pageView.contentChanged() }
    header.setNeedsDisplay()
  }

  // MARK: Band spring

  /// Grows the band from `from` to the range's nights, or snaps it when motion is reduced.
  func animateBand(from: CGFloat?, to nights: CGFloat) {
    if let from {
      band.value = from
      band.velocity = 0
      model.bandProgress = from
    }
    band.target = nights
    model.bandAlpha = 1
    if model.reducedMotion || from == nights {
      band.value = nights
      band.velocity = 0
      model.bandProgress = nights
      updateBands()
      if model.reducedMotion { fadeBandIn() }
      return
    }
    updateBands()
    startLink()
  }

  func setBand(_ nights: CGFloat) {
    link?.invalidate()
    link = nil
    band = Spring(value: nights, velocity: 0, target: nights)
    model.bandProgress = nights
    updateBands()
  }

  private func fadeBandIn() {
    for case let cell as CalendarPageCell in collection.visibleCells {
      let fade = CATransition()
      fade.type = .fade
      fade.duration = 0.15
      cell.pageView.layer.add(fade, forKey: "band")
    }
  }

  private func startLink() {
    guard link == nil else { return }
    lastTick = CACurrentMediaTime()
    let link = CADisplayLink(target: self, selector: #selector(tick(_:)))
    link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
    link.add(to: .main, forMode: .common)
    self.link = link
  }

  @objc private func tick(_ link: CADisplayLink) {
    let now = link.timestamp
    let elapsed = CGFloat(now - lastTick)
    lastTick = now
    let settled = band.step(elapsed, response: model.springDuration * 1.4, damping: model.springDamping)
    model.bandProgress = max(0, band.value)
    updateBands()
    if settled {
      link.invalidate()
      self.link = nil
    }
  }

  private func updateBands() {
    for case let cell as CalendarPageCell in collection.visibleCells { cell.pageView.updateBand() }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      link?.invalidate()
      link = nil
      band.value = band.target
      model.bandProgress = band.target
    }
  }

  // MARK: Collection

  func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int { pageCount }

  func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell {
    let cell = collectionView.dequeueReusableCell(withReuseIdentifier: "page", for: indexPath) as! CalendarPageCell
    cell.pageView.model = model
    cell.pageView.onActivate = { [weak self] day, origin in self?.activate(day, origin: origin) }
    cell.pageView.configure(page: page(at: indexPath.item), animated: false)
    return cell
  }

  func collectionView(_ collectionView: UICollectionView, layout collectionViewLayout: UICollectionViewLayout, sizeForItemAt indexPath: IndexPath) -> CGSize {
    let size = collectionView.bounds.size
    guard model.layout == .months else { return size }
    return CGSize(width: size.width, height: model.pageHeight(page(at: indexPath.item), scale: scale))
  }

  func scrollViewDidScroll(_ scrollView: UIScrollView) {
    reportWindow()
  }

  func scrollViewDidEndDecelerating(_ scrollView: UIScrollView) { reportPage() }
  func scrollViewDidEndScrollingAnimation(_ scrollView: UIScrollView) { reportPage() }
  func scrollViewDidEndDragging(_ scrollView: UIScrollView, willDecelerate decelerate: Bool) {
    if !decelerate { reportPage() }
  }

  private func visibleIndices() -> ClosedRange<Int>? {
    let items = collection.indexPathsForVisibleItems.map(\.item)
    guard let low = items.min(), let high = items.max() else { return nil }
    return low...high
  }

  private func reportWindow() {
    guard let visible = visibleIndices() else { return }
    let first = page(at: visible.lowerBound - 1).first
    let last = page(at: visible.upperBound + 1).last
    if let reported = reportedWindow, reported.0 == first, reported.1 == last { return }
    reportedWindow = (first, last)
    onWindow?(first, last)
  }

  /// The page under the middle (paged, week) or at the top (months).
  private func currentIndex() -> Int? {
    let offset = collection.contentOffset
    let point = model.layout == .months
      ? CGPoint(x: collection.bounds.midX, y: offset.y + 1)
      : CGPoint(x: offset.x + collection.bounds.width / 2, y: collection.bounds.midY)
    return collection.indexPathForItem(at: point)?.item
  }

  private func reportPage() {
    guard let index = currentIndex() else { return }
    let first = page(at: index).first
    if reportedPage == first { return }
    reportedPage = first
    onPage?(first)
    if model.layout != .months {
      UIAccessibility.post(notification: .pageScrolled, argument: page(at: index).month.map { model.title(of: $0) })
    }
  }

  // MARK: Input

  private func activate(_ day: CivilDay, origin: String) {
    if origin == "touch", !isFirstResponder, model.keyboardDay != nil {
      model.keyboardDay = nil
      refreshText()
    }
    onSelect?(day, origin)
  }

  override var keyCommands: [UIKeyCommand]? {
    let inputs = [UIKeyCommand.inputLeftArrow, UIKeyCommand.inputRightArrow, UIKeyCommand.inputUpArrow,
                  UIKeyCommand.inputDownArrow, UIKeyCommand.inputPageUp, UIKeyCommand.inputPageDown, "\r", " "]
    return inputs.map { input in
      let command = UIKeyCommand(input: input, modifierFlags: [], action: #selector(key(_:)))
      command.wantsPriorityOverSystemBehavior = true
      return command
    }
  }

  @objc private func key(_ command: UIKeyCommand) {
    let current = model.keyboardDay ?? model.today
    let rtl = effectiveUserInterfaceLayoutDirection == .rightToLeft
    var next = current
    switch command.input {
    case UIKeyCommand.inputLeftArrow: next = current.adding(rtl ? 1 : -1)
    case UIKeyCommand.inputRightArrow: next = current.adding(rtl ? -1 : 1)
    case UIKeyCommand.inputUpArrow: next = current.adding(-7)
    case UIKeyCommand.inputDownArrow: next = current.adding(7)
    case UIKeyCommand.inputPageUp:
      next = model.layout == .week ? current.adding(-7) : CivilMonthIndex(index: CivilMonthIndex(current).index - 1).first
    case UIKeyCommand.inputPageDown:
      next = model.layout == .week ? current.adding(7) : CivilMonthIndex(index: CivilMonthIndex(current).index + 1).first
    default:
      if model.availability(current) == .available { onSelect?(current, "keyboard") }
      return
    }
    if let minimum = model.minimum, next < minimum { next = minimum }
    if let maximum = model.maximum, next > maximum { next = maximum }
    model.keyboardDay = next
    let target = index(of: next)
    if visibleIndices().map({ !$0.contains(target) }) ?? true || (model.layout != .months && currentIndex() != target) {
      show(next, animated: !model.reducedMotion)
    }
    refreshText()
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    super.touchesBegan(touches, with: event)
    if !isFirstResponder { becomeFirstResponder() }
  }
}

/// The Nitro host for `NativeCalendar`. Props land on the shared model; `afterUpdate` decides
/// what changed: pages, text, selection shapes or the band spring.
final class HybridNativeCalendar: HybridNativeCalendarSpec {
  typealias AllowedChildrenType = Never

  private let grid = CalendarGridView()
  var view: UIView { grid }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var layoutMode = "paged"
  var selectionMode = "single"
  var firstWeekday: Double = 0
  var today = ""
  var minimum: String?
  var maximum: String?
  var disabledWeekdays: [Double] = []
  var anchorDate = ""
  var anchorRevision: Double = -1
  var animateAnchor = false
  var selectedDates: [String] = []
  var rangeStart: String?
  var rangeEnd: String?
  var rangeEndFirst: String?
  var rangeEndLast: String?
  var markDates: [String] = []
  var markFlags: [Double] = []
  var markSubtitles: [String] = []
  var markSubtitleColors: [Double] = []
  var markDotCounts: [Double] = []
  var markDotColors: [Double] = []
  var markAccessibility: [String] = []
  var marksRevision: Double = -1
  var weekdaySymbols: [String] = []
  var weekdayNames: [String] = []
  var monthNames: [String] = []
  var monthTitlePattern = "{month} {year}"
  var dayLabelPattern = "{weekday}, {month} {day}, {year}"
  var label = ""
  var todayLabel = ""
  var selectedLabel = ""
  var startLabel = ""
  var endLabel = ""
  var inRangeLabel = ""
  var unavailableLabel = ""
  var showsWeekdays = true
  var showsMonthTitles = true
  var showsSubtitles = false
  var fontSize: Double = 17
  var accentColor: Double = 0
  var accentForegroundColor: Double = 0
  var rangeColor: Double = 0
  var rangeForegroundColor: Double = 0
  var foregroundColor: Double = 0
  var mutedColor: Double = 0
  var todayColor: Double = 0
  var surfaceColor: Double = 0
  var separatorColor: Double = 0
  var reducedMotion = false
  var springDuration: Double = 0.3
  var springDamping: Double = 0.86
  var onSelectDay: (any Callback<(String, String), Void>)?
  var onVisibleRangeChange: (any Callback<(String, String), Void>)?
  var onPageChange: (any Callback<String, Void>)?

  private var appliedAnchor: Double = -1
  private var appliedMarks: Double = -1
  private var structure = ""
  private var mounted = false

  override init() throws {
    try super.init()
    let pointer = Unmanaged.passUnretained(grid).toOpaque()
    NLSetMeasureCallback(layoutNode.ref, pointer) { pointer, width, widthMode, height, heightMode in
      guard let pointer else { return NLSize(width: 0, height: 0) }
      let grid = Unmanaged<CalendarGridView>.fromOpaque(pointer).takeUnretainedValue()
      let model = grid.model
      let scale = model.scale(grid.traitCollection)
      let natural: CGFloat
      switch model.layout {
      case .week:
        natural = (model.showsWeekdays ? model.weekdayRowHeight(scale) : 0) + model.rowHeight(scale)
      case .paged:
        natural = model.pageHeight(CalendarPage(gridStart: CivilDay(number: 0), rows: 6, month: nil), scale: scale)
      case .months:
        natural = 480
      }
      let resolvedWidth = widthMode == NLMeasureUndefined || !width.isFinite ? 320 : width
      let resolvedHeight: Float
      if model.layout == .months, heightMode != NLMeasureUndefined, height.isFinite { resolvedHeight = height }
      else if heightMode == NLMeasureExactly { resolvedHeight = height }
      else if heightMode == NLMeasureAtMost { resolvedHeight = min(height, Float(ceil(natural))) }
      else { resolvedHeight = Float(ceil(natural)) }
      return NLSize(width: resolvedWidth, height: resolvedHeight)
    }
    grid.onSelect = { [weak self] day, origin in
      do { try self?.onSelectDay?.callSync((day.text, origin)) } catch { UIErrorHandler.report(error) }
    }
    grid.onWindow = { [weak self] first, last in
      do { try self?.onVisibleRangeChange?.callSync((first.text, last.text)) } catch { UIErrorHandler.report(error) }
    }
    grid.onPage = { [weak self] first in
      do { try self?.onPageChange?.callSync(first.text) } catch { UIErrorHandler.report(error) }
    }
  }

  func setFrame(frame: Frame) throws {
    grid.frame = CGRect(x: frame.x, y: frame.y, width: frame.width, height: frame.height)
  }

  private func color(_ value: Double) -> UIColor { UIColor(rgba: UInt32(value)) }

  func afterUpdate() {
    let model = grid.model
    let previous = (start: model.rangeStart, end: model.rangeEnd, selected: model.selected)

    model.layout = CalendarLayoutMode(layoutMode)
    model.mode = selectionMode
    model.firstWeekday = Int(firstWeekday) % 7
    model.today = CivilDay(today) ?? model.today
    model.minimum = CivilDay(minimum)
    model.maximum = CivilDay(maximum)
    model.disabledWeekdays = Set(disabledWeekdays.map { Int($0) })
    model.selected = Set(selectedDates.compactMap { CivilDay($0) })
    model.rangeStart = CivilDay(rangeStart)
    model.rangeEnd = CivilDay(rangeEnd)
    model.endFirst = CivilDay(rangeEndFirst)
    model.endLast = CivilDay(rangeEndLast)
    model.weekdaySymbols = weekdaySymbols
    model.weekdayNames = weekdayNames
    model.monthNames = monthNames
    model.monthTitlePattern = monthTitlePattern
    model.dayLabelPattern = dayLabelPattern
    model.todayLabel = todayLabel
    model.selectedLabel = selectedLabel
    model.startLabel = startLabel
    model.endLabel = endLabel
    model.inRangeLabel = inRangeLabel
    model.unavailableLabel = unavailableLabel
    model.showsWeekdays = showsWeekdays
    model.showsMonthTitles = showsMonthTitles
    model.showsSubtitles = showsSubtitles
    model.baseFontSize = CGFloat(fontSize)
    model.accent = color(accentColor)
    model.accentForeground = color(accentForegroundColor)
    model.range = color(rangeColor)
    model.rangeForeground = color(rangeForegroundColor)
    model.foreground = color(foregroundColor)
    model.muted = color(mutedColor)
    model.todayColor = color(todayColor)
    model.surface = color(surfaceColor)
    model.separator = color(separatorColor)
    model.reducedMotion = reducedMotion
    model.springDuration = CGFloat(springDuration)
    model.springDamping = CGFloat(springDamping)
    grid.accessibilityLabel = label

    if marksRevision != appliedMarks {
      appliedMarks = marksRevision
      var marks: [CivilDay: DayMark] = [:]
      var dotIndex = 0
      for (index, text) in markDates.enumerated() {
        guard let day = CivilDay(text) else { continue }
        let flags = index < markFlags.count ? Int(markFlags[index]) : 0
        let dots = index < markDotCounts.count ? Int(markDotCounts[index]) : 0
        var mark = DayMark()
        mark.disabled = flags & 1 != 0
        mark.unavailable = flags & 2 != 0
        mark.subtitle = index < markSubtitles.count ? markSubtitles[index] : ""
        let subtitleColor = index < markSubtitleColors.count ? markSubtitleColors[index] : 0
        mark.subtitleColor = subtitleColor == 0 ? nil : color(subtitleColor)
        mark.dots = (0..<dots).compactMap { offset in
          let position = dotIndex + offset
          return position < markDotColors.count ? color(markDotColors[position]) : nil
        }
        dotIndex += dots
        mark.spoken = index < markAccessibility.count ? markAccessibility[index] : ""
        marks[day] = mark
      }
      model.marks = marks
    }

    let anchor = CivilDay(anchorDate) ?? model.today
    let shape = "\(layoutMode)|\(model.firstWeekday)|\(minimum ?? "")|\(maximum ?? "")|\(showsMonthTitles)|\(showsWeekdays)|\(showsSubtitles)"
    if shape != structure || !mounted {
      structure = shape
      mounted = true
      appliedAnchor = anchorRevision
      grid.reloadPages(anchor: anchor)
      syncBand(previousStart: nil, previousEnd: nil, animated: false)
      return
    }
    if anchorRevision != appliedAnchor {
      appliedAnchor = anchorRevision
      grid.show(anchor, animated: animateAnchor && !reducedMotion)
    }
    let selectionChanged = previous.start != model.rangeStart || previous.end != model.rangeEnd || previous.selected != model.selected
    grid.refreshVisible(animated: selectionChanged && grid.window != nil)
    if selectionChanged { syncBand(previousStart: previous.start, previousEnd: previous.end, animated: grid.window != nil) }
  }

  /// Origin-aware band: a new range grows from its start; a moved end extends or shrinks.
  private func syncBand(previousStart: CivilDay?, previousEnd: CivilDay?, animated: Bool) {
    let model = grid.model
    guard model.mode == "range", let start = model.rangeStart, let end = model.rangeEnd, end > start else {
      grid.setBand(0)
      return
    }
    let nights = CGFloat(end.number - start.number)
    guard animated else {
      grid.setBand(nights)
      return
    }
    if previousStart == start, let previousEnd, previousEnd > start {
      grid.animateBand(from: nil, to: nights)
    } else {
      grid.animateBand(from: 0, to: nights)
    }
  }
}
