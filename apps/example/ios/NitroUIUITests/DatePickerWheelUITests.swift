import XCTest

/// Turns one real UIDatePicker wheel the way a finger does, through XCUITest's own wheel
/// gesture, and reads the result from the example app's screen.
///
/// The DatePicker demo's "Month end" field starts on Jan 31, 2027 and has no bounds. Only the
/// month wheel is turned to February. UIKit, not the kit, must shorten the day to 28 and keep
/// the year, and the confirmed date the demo prints must say so.
@MainActor
final class DatePickerWheelUITests: XCTestCase {
  override func setUp() async throws {
    continueAfterFailure = false
  }

  func testMonthWheelClampsDayInLightScheme() throws {
    try turnMonthWheelFromJanuary31(scheme: "light")
  }

  func testMonthWheelClampsDayInDarkScheme() throws {
    try turnMonthWheelFromJanuary31(scheme: "dark")
  }

  private func turnMonthWheelFromJanuary31(scheme: String) throws {
    let app = XCUIApplication()
    app.launchArguments += ["-exampleRoute", "date-picker", "-exampleScheme", scheme]
    // Month names follow the language. Wheel order follows the region, so the assertions read
    // the wheels by what they show instead of by position.
    app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()

    let before = app.staticTexts["Confirmed date: 2027-01-31"]
    try scroll(app, until: before)

    let field = element(in: app, labelPrefix: "Month end date")
    XCTAssertTrue(field.waitForExistence(timeout: 5), app.debugDescription)
    field.tap()

    let wheels = app.datePickers.firstMatch.pickerWheels
    XCTAssertTrue(wheels.firstMatch.waitForExistence(timeout: 5), app.debugDescription)
    XCTAssertEqual(shownDate(wheels), ShownDate(month: "January", day: 31, year: 2027))
    attachScreenshot(app, named: "\(scheme)-before")

    let month = wheels.matching(NSPredicate(format: "value BEGINSWITH 'January'")).firstMatch
    month.adjust(toPickerWheelValue: "February")

    // UIDatePicker composes the date from all wheels: February has no 31st in 2027, so the day
    // wheel settles on 28 and the year wheel is untouched.
    let clamped = NSPredicate { _, _ in self.shownDate(wheels) == ShownDate(month: "February", day: 28, year: 2027) }
    wait(for: [expectation(for: clamped, evaluatedWith: nil)], timeout: 5)
    XCTAssertEqual(shownDate(wheels), ShownDate(month: "February", day: 28, year: 2027))
    attachScreenshot(app, named: "\(scheme)-after-month-wheel")

    app.buttons["Done"].tap()
    let after = app.staticTexts["Confirmed date: 2027-02-28"]
    XCTAssertTrue(after.waitForExistence(timeout: 5), app.debugDescription)
    XCTAssertFalse(before.exists)
    attachScreenshot(app, named: "\(scheme)-confirmed")
  }

  private struct ShownDate: Equatable {
    var month: String?
    var day: Int?
    var year: Int?
  }

  /// The month name, day and year the wheels show, in whatever order the region lays them out.
  private func shownDate(_ wheels: XCUIElementQuery) -> ShownDate {
    var shown = ShownDate()
    for wheel in wheels.allElementsBoundByIndex {
      // XCUITest may append ", n of m"; some regions write the day as "31.".
      let raw = (wheel.value as? String ?? "").components(separatedBy: ", ").first ?? ""
      let digits = raw.filter(\.isNumber)
      if digits.isEmpty {
        shown.month = raw
      } else if digits.count == 4 {
        shown.year = Int(digits)
      } else {
        shown.day = Int(digits)
      }
    }
    return shown
  }

  private func element(in app: XCUIApplication, labelPrefix: String) -> XCUIElement {
    app.descendants(matching: .any)
      .matching(NSPredicate(format: "label BEGINSWITH %@ AND elementType != %d", labelPrefix, XCUIElement.ElementType.staticText.rawValue))
      .firstMatch
  }

  /// Scroll the month-end section into view when it starts below the visible area.
  private func scroll(_ app: XCUIApplication, until target: XCUIElement) throws {
    for _ in 0..<8 where !(target.exists && target.isHittable) {
      app.swipeUp(velocity: .slow)
    }
    XCTAssertTrue(target.waitForExistence(timeout: 2) && target.isHittable, app.debugDescription)
  }

  private func attachScreenshot(_ app: XCUIApplication, named name: String) {
    let attachment = XCTAttachment(screenshot: app.screenshot())
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }
}
