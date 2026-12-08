internal import Foundation

/// A Gregorian day as a count of days since 1970-01-01, the same integer math as the JavaScript
/// engine (`calendar/civil.ts`), so both sides agree on every day without time zones.
struct CivilDay: Hashable, Comparable {
  let number: Int

  init(number: Int) { self.number = number }

  init(year: Int, month: Int, day: Int) {
    let y = month <= 2 ? year - 1 : year
    let era = (y >= 0 ? y : y - 399) / 400
    let yoe = y - era * 400
    let mp = (month + 9) % 12
    let doy = (153 * mp + 2) / 5 + day - 1
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
    number = era * 146_097 + doe - 719_468
  }

  /// `YYYY-MM-DD`, or nil.
  init?(_ text: String?) {
    guard let text, text.count == 10 else { return nil }
    let fields = text.split(separator: "-").compactMap { Int($0) }
    guard fields.count == 3, (1...12).contains(fields[1]), (1...31).contains(fields[2]) else { return nil }
    self.init(year: fields[0], month: fields[1], day: fields[2])
  }

  var parts: (year: Int, month: Int, day: Int) {
    let z = number + 719_468
    let era = (z >= 0 ? z : z - 146_096) / 146_097
    let doe = z - era * 146_097
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
    let mp = (5 * doy + 2) / 153
    let day = doy - (153 * mp + 2) / 5 + 1
    let month = mp < 10 ? mp + 3 : mp - 9
    return (yoe + era * 400 + (month <= 2 ? 1 : 0), month, day)
  }

  var text: String {
    let (year, month, day) = parts
    return String(format: "%04d-%02d-%02d", year, month, day)
  }

  /// 0 is Sunday.
  var weekday: Int { ((number + 4) % 7 + 7) % 7 }

  func adding(_ days: Int) -> CivilDay { CivilDay(number: number + days) }

  static func < (lhs: CivilDay, rhs: CivilDay) -> Bool { lhs.number < rhs.number }

  static func daysInMonth(year: Int, month: Int) -> Int {
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)
    return [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
  }

  func startOfWeek(_ firstWeekday: Int) -> CivilDay {
    adding(-((weekday - firstWeekday + 7) % 7))
  }
}

/// A Gregorian month as a count of months since year 0.
struct CivilMonthIndex: Hashable, Comparable {
  let index: Int

  init(index: Int) { self.index = index }
  init(year: Int, month: Int) { index = year * 12 + month - 1 }
  init(_ day: CivilDay) {
    let parts = day.parts
    self.init(year: parts.year, month: parts.month)
  }

  var year: Int { index >= 0 ? index / 12 : (index - 11) / 12 }
  var month: Int { index - year * 12 + 1 }
  var first: CivilDay { CivilDay(year: year, month: month, day: 1) }
  var dayCount: Int { CivilDay.daysInMonth(year: year, month: month) }
  var last: CivilDay { first.adding(dayCount - 1) }

  static func < (lhs: CivilMonthIndex, rhs: CivilMonthIndex) -> Bool { lhs.index < rhs.index }

  /// Rows of the month grid when weeks start on `firstWeekday`.
  func weekCount(_ firstWeekday: Int) -> Int {
    let leading = (first.weekday - firstWeekday + 7) % 7
    return (leading + dayCount + 6) / 7
  }
}
