internal import UIKit

/// Seconds since midnight for `HH:mm:ss`, and back. Times carry no date or time zone.
enum CivilClock {
  static func seconds(_ time: String?) -> Int? {
    guard let fields = time?.split(separator: ":").compactMap({ Int($0) }), fields.count >= 2 else { return nil }
    let value = fields[0] * 3600 + fields[1] * 60 + (fields.count > 2 ? fields[2] : 0)
    return (0..<86_400).contains(value) ? value : nil
  }

  static func text(_ seconds: Int) -> String {
    let value = ((seconds % 86_400) + 86_400) % 86_400
    return String(format: "%02d:%02d:%02d", value / 3600, value % 3600 / 60, value % 60)
  }

  /// A GMT calendar on a fixed day, so `UIDatePicker` shows wall-clock times unchanged.
  static let calendar: Calendar = {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .gmt
    return calendar
  }()

  static func date(_ seconds: Int) -> Date {
    Date(timeIntervalSinceReferenceDate: TimeInterval(seconds))
  }

  static func seconds(of date: Date) -> Int {
    let parts = calendar.dateComponents([.hour, .minute, .second], from: date)
    return (parts.hour ?? 0) * 3600 + (parts.minute ?? 0) * 60 + (parts.second ?? 0)
  }

  /// The picker's locale with the requested hour cycle, e.g. `en_US@hours=h23`.
  static func locale(_ identifier: String, hourCycle: String) -> Locale {
    let base = identifier.isEmpty ? Locale.current.identifier : identifier.replacingOccurrences(of: "-", with: "_")
    let root = base.split(separator: "@").first.map(String.init) ?? base
    return Locale(identifier: "\(root)@hours=\(hourCycle == "h12" ? "h12" : "h23")")
  }
}

/// Hour, minute and second wheels for times with seconds, which `UIDatePicker` cannot edit.
final class TimeWheels: UIPickerView, UIPickerViewDataSource, UIPickerViewDelegate {
  var onChange: ((Int) -> Void)?
  var twelveHour = false { didSet { if oldValue != twelveHour { reloadAllComponents() } } }
  var minuteInterval = 1 { didSet { if oldValue != minuteInterval { reloadAllComponents() } } }
  var limits = (lower: 0, upper: 86_399)
  var labels = (hour: "", minute: "", second: "")
  var dayPeriods = ["AM", "PM"]
  var numberFormatter = NumberFormatter()

  private enum Column { case hour, minute, second, period }
  private var columns: [Column] { twelveHour ? [.hour, .minute, .second, .period] : [.hour, .minute, .second] }

  override init(frame: CGRect) {
    super.init(frame: frame)
    dataSource = self
    delegate = self
    numberFormatter.minimumIntegerDigits = 2
  }

  required init?(coder: NSCoder) { nil }

  var seconds: Int {
    let hourRow = selectedRow(inComponent: 0)
    var hour = twelveHour ? (hourRow + 1) % 12 : hourRow
    if twelveHour, selectedRow(inComponent: 3) == 1 { hour += 12 }
    return hour * 3600 + selectedRow(inComponent: 1) * minuteInterval * 60 + selectedRow(inComponent: 2)
  }

  func show(_ seconds: Int, animated: Bool) {
    let clamped = min(max(seconds, limits.lower), limits.upper)
    let hour = clamped / 3600
    selectRow(twelveHour ? (hour + 11) % 12 : hour, inComponent: 0, animated: animated)
    selectRow(min(clamped % 3600 / 60 / max(minuteInterval, 1), 60 / max(minuteInterval, 1) - 1), inComponent: 1, animated: animated)
    selectRow(clamped % 60, inComponent: 2, animated: animated)
    if twelveHour { selectRow(hour < 12 ? 0 : 1, inComponent: 3, animated: animated) }
  }

  func numberOfComponents(in pickerView: UIPickerView) -> Int { columns.count }

  func pickerView(_ pickerView: UIPickerView, numberOfRowsInComponent component: Int) -> Int {
    switch columns[component] {
    case .hour: twelveHour ? 12 : 24
    case .minute: 60 / max(minuteInterval, 1)
    case .second: 60
    case .period: 2
    }
  }

  func pickerView(_ pickerView: UIPickerView, titleForRow row: Int, forComponent component: Int) -> String? {
    switch columns[component] {
    case .hour: twelveHour ? "\(row + 1)" : numberFormatter.string(from: NSNumber(value: row))
    case .minute: numberFormatter.string(from: NSNumber(value: row * minuteInterval))
    case .second: numberFormatter.string(from: NSNumber(value: row))
    case .period: dayPeriods[row]
    }
  }

  func pickerView(_ pickerView: UIPickerView, accessibilityLabelForComponent component: Int) -> String? {
    switch columns[component] {
    case .hour: labels.hour
    case .minute: labels.minute
    case .second: labels.second
    case .period: nil
    }
  }

  func pickerView(_ pickerView: UIPickerView, didSelectRow row: Int, inComponent component: Int) {
    let value = seconds
    let clamped = min(max(value, limits.lower), limits.upper)
    if clamped != value { show(clamped, animated: true) }
    onChange?(clamped)
  }
}
