internal import UIKit

/// One day's marks from JavaScript.
struct DayMark {
  var disabled = false
  var unavailable = false
  var subtitle = ""
  var subtitleColor: UIColor?
  var dots: [UIColor] = []
  var spoken = ""
}

enum CalendarLayoutMode {
  case months, paged, week

  init(_ text: String) {
    switch text {
    case "months": self = .months
    case "week": self = .week
    default: self = .paged
    }
  }
}

/// A page of the grid: a month, or one week in the strip.
struct CalendarPage: Equatable {
  /// First day drawn in the first cell of the first row.
  let gridStart: CivilDay
  let rows: Int
  /// The month this page shows, or nil for a week.
  let month: CivilMonthIndex?

  var first: CivilDay { month?.first ?? gridStart }
  var last: CivilDay { month?.last ?? gridStart.adding(6) }

  func contains(_ day: CivilDay) -> Bool { day >= first && day <= last }
}

/// Everything a page needs to draw and speak, shared by every page of one host.
final class CalendarModel {
  var layout = CalendarLayoutMode.paged
  var mode = "single"
  var firstWeekday = 0
  var today = CivilDay(number: 0)
  var minimum: CivilDay?
  var maximum: CivilDay?
  var disabledWeekdays = Set<Int>()

  var selected = Set<CivilDay>()
  var rangeStart: CivilDay?
  var rangeEnd: CivilDay?
  var endFirst: CivilDay?
  var endLast: CivilDay?
  var marks: [CivilDay: DayMark] = [:]

  var weekdaySymbols: [String] = []
  var weekdayNames: [String] = []
  var monthNames: [String] = []
  var monthTitlePattern = "{month} {year}"
  var dayLabelPattern = "{weekday}, {month} {day}, {year}"
  var todayLabel = ""
  var selectedLabel = ""
  var startLabel = ""
  var endLabel = ""
  var inRangeLabel = ""
  var unavailableLabel = ""
  var showsWeekdays = true
  var showsMonthTitles = true
  var showsSubtitles = false

  var baseFontSize: CGFloat = 17
  var accent = UIColor.tintColor
  var accentForeground = UIColor.white
  var range = UIColor.systemFill
  var rangeForeground = UIColor.label
  var foreground = UIColor.label
  var muted = UIColor.secondaryLabel
  var todayColor = UIColor.tintColor
  var surface = UIColor.systemBackground
  var separator = UIColor.separator

  var reducedMotion = false
  var springDuration: CGFloat = 0.3
  var springDamping: CGFloat = 0.86

  /// Days of the range band drawn past the start; the host's spring moves it toward the nights.
  var bandProgress: CGFloat = 0
  var bandAlpha: CGFloat = 1

  /// The day a hardware keyboard moves; drawn with a focus ring.
  var keyboardDay: CivilDay?

  var locale = Locale.current
  lazy var numberFormatter: NumberFormatter = makeNumberFormatter()

  func makeNumberFormatter() -> NumberFormatter {
    let formatter = NumberFormatter()
    formatter.locale = locale
    formatter.numberStyle = .none
    formatter.usesGroupingSeparator = false
    return formatter
  }

  // MARK: Metrics

  /// Body text scale for Dynamic Type, clamped like the JavaScript layout contract.
  func scale(_ traits: UITraitCollection) -> CGFloat {
    let scaled = UIFontMetrics(forTextStyle: .body).scaledValue(for: 17, compatibleWith: traits)
    return min(max(scaled / 17, 1), 1.6)
  }

  func rowHeight(_ scale: CGFloat) -> CGFloat { (46 + (showsSubtitles ? 14 : 0)) * scale }
  func weekdayRowHeight(_ scale: CGFloat) -> CGFloat { 28 * scale }
  func titleHeight(_ scale: CGFloat) -> CGFloat { 44 * scale }

  /// Weekday row inside pages: paged and week. The months layout pins one above the list.
  var pageHasWeekdays: Bool { showsWeekdays && layout != .months }
  var pageHasTitle: Bool { showsMonthTitles && layout != .week }

  func pageHeight(_ page: CalendarPage, scale: CGFloat) -> CGFloat {
    let rows = layout == .paged ? 6 : page.rows
    return (pageHasTitle ? titleHeight(scale) : 0) + (pageHasWeekdays ? weekdayRowHeight(scale) : 0)
      + CGFloat(rows) * rowHeight(scale) + (layout == .months ? 8 * scale : 0)
  }

  // MARK: Pages

  func page(month: CivilMonthIndex) -> CalendarPage {
    CalendarPage(gridStart: month.first.startOfWeek(firstWeekday), rows: month.weekCount(firstWeekday), month: month)
  }

  func page(week start: CivilDay) -> CalendarPage {
    CalendarPage(gridStart: start.startOfWeek(firstWeekday), rows: 1, month: nil)
  }

  func title(of month: CivilMonthIndex) -> String {
    let name = monthNames.indices.contains(month.month - 1) ? monthNames[month.month - 1] : "\(month.month)"
    return monthTitlePattern
      .replacingOccurrences(of: "{month}", with: name)
      .replacingOccurrences(of: "{year}", with: "\(month.year)")
  }

  // MARK: Day state

  enum Availability { case available, disabled, unavailable }

  func availability(_ day: CivilDay) -> Availability {
    if let minimum, day < minimum { return .disabled }
    if let maximum, day > maximum { return .disabled }
    if disabledWeekdays.contains(day.weekday) { return .disabled }
    if let mark = marks[day] {
      if mark.disabled { return .disabled }
      if mark.unavailable { return .unavailable }
    }
    return .available
  }

  enum Role { case none, single, start, end, inside }

  func role(_ day: CivilDay) -> Role {
    if mode == "range" {
      guard let start = rangeStart else { return .none }
      if day == start { return .start }
      guard let end = rangeEnd else { return .none }
      if day == end { return .end }
      return day > start && day < end ? .inside : .none
    }
    return selected.contains(day) ? .single : .none
  }

  /// Days after an open range's start that cannot end it.
  func cannotEnd(_ day: CivilDay) -> Bool {
    guard mode == "range", let start = rangeStart, rangeEnd == nil, day > start else { return false }
    if let endFirst, day < endFirst { return true }
    if let endLast, day > endLast { return true }
    return false
  }

  /// Days that get a filled endpoint shape.
  func hasEndpoint(_ day: CivilDay) -> Bool {
    switch role(day) {
    case .single, .start, .end: true
    default: false
    }
  }

  func spokenLabel(_ day: CivilDay) -> String {
    let (year, month, number) = day.parts
    var text = dayLabelPattern
      .replacingOccurrences(of: "{weekday}", with: weekdayNames.indices.contains(day.weekday) ? weekdayNames[day.weekday] : "")
      .replacingOccurrences(of: "{month}", with: monthNames.indices.contains(month - 1) ? monthNames[month - 1] : "\(month)")
      .replacingOccurrences(of: "{day}", with: "\(number)")
      .replacingOccurrences(of: "{year}", with: "\(year)")
    var extras: [String] = []
    if day == today, !todayLabel.isEmpty { extras.append(todayLabel) }
    switch role(day) {
    case .start: if !startLabel.isEmpty { extras.append(startLabel) }
    case .end: if !endLabel.isEmpty { extras.append(endLabel) }
    case .inside: if !inRangeLabel.isEmpty { extras.append(inRangeLabel) }
    case .single: if !selectedLabel.isEmpty { extras.append(selectedLabel) }
    case .none: break
    }
    if availability(day) == .unavailable, !unavailableLabel.isEmpty { extras.append(unavailableLabel) }
    if let spoken = marks[day]?.spoken, !spoken.isEmpty { extras.append(spoken) }
    if !extras.isEmpty { text += ", " + extras.joined(separator: ", ") }
    return text
  }
}
