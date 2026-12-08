import XCTest

/// Plays the capture plan supplied by record-promos.mjs on a dedicated iOS simulator.
@MainActor
final class PromoRecordingUITests: XCTestCase {
  private struct Take: Decodable {
    let name: String
    let route: String
    let scheme: String
    let arguments: [String]?
    let prepare: [Action]?
    let actions: [Action]
  }

  private enum Operation: String, Decodable {
    case wait, tap, drag, scroll, screenshot
  }

  private struct Action: Decodable {
    let operation: Operation
    let label: String?
    let point: [CGFloat]?
    let end: [CGFloat]?
    let seconds: TimeInterval?
  }

  func testRecordPromos() throws {
    guard let session = ProcessInfo.processInfo.environment["NITRO_PROMO_SESSION"] else {
      throw XCTSkip("Promo capture runs on demand via apps/example/scripts/record-promos.mjs.")
    }
    let folder = URL(fileURLWithPath: session, isDirectory: true)
    let plan = folder.appendingPathComponent("plan.json")
    let takes = try JSONDecoder().decode([Take].self, from: Data(contentsOf: plan))
    continueAfterFailure = false

    for take in takes {
      try XCTContext.runActivity(named: take.name) { _ in
        let app = XCUIApplication()
        app.launchArguments = [
          "-exampleRoute", take.route,
          "-exampleScheme", take.scheme,
          "-exampleLocale", "en",
          "-AppleLanguages", "(en)",
          "-AppleLocale", "en_US",
        ] + (take.arguments ?? [])
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        for action in take.prepare ?? [] {
          try perform(action, in: app, folder: folder, take: take.name)
        }

        try signal("ready", take: take.name, in: folder)
        try awaitSignal("recording", take: take.name, in: folder)
        for action in take.actions {
          try perform(action, in: app, folder: folder, take: take.name)
        }
        try signal("done", take: take.name, in: folder)
        try awaitSignal("saved", take: take.name, in: folder)
        app.terminate()
      }
    }
  }

  private func perform(_ action: Action, in app: XCUIApplication, folder: URL, take: String) throws {
    switch action.operation {
    case .wait:
      Thread.sleep(forTimeInterval: action.seconds ?? 1)
    case .tap:
      if let label = action.label {
        let predicate = NSPredicate(
          format: "(label == %@ OR label BEGINSWITH %@) AND elementType != %d",
          label, label + ",", XCUIElement.ElementType.staticText.rawValue
        )
        let matches = app.descendants(matching: .any).matching(predicate)
        let target = try XCTUnwrap(
          matches.allElementsBoundByIndex.first(where: { $0.isHittable }),
          "Expected a visible control labeled \(label).\n\(app.debugDescription)"
        )
        target.tap()
      } else {
        try coordinate(action.point, in: app).tap()
      }
    case .drag, .scroll:
      let start = try coordinate(action.point, in: app)
      let end = try coordinate(action.end, in: app)
      let hold = action.operation == .drag ? 0.3 : 0.07
      start.press(forDuration: hold, thenDragTo: end, withVelocity: XCUIGestureVelocity(action.seconds ?? 220), thenHoldForDuration: action.operation == .drag ? 0.5 : 0)
    case .screenshot:
      let label = try XCTUnwrap(action.label)
      try XCUIScreen.main.screenshot().pngRepresentation
        .write(to: folder.appendingPathComponent("\(take)-\(label).png"), options: .atomic)
    }
  }

  private func coordinate(_ point: [CGFloat]?, in app: XCUIApplication) throws -> XCUICoordinate {
    let point = try XCTUnwrap(point)
    XCTAssertEqual(point.count, 2)
    return app.coordinate(withNormalizedOffset: CGVector(dx: point[0], dy: point[1]))
  }

  private func signal(_ name: String, take: String, in folder: URL) throws {
    try Data().write(to: folder.appendingPathComponent("\(take).\(name)"), options: .atomic)
  }

  private func awaitSignal(_ name: String, take: String, in folder: URL) throws {
    let path = folder.appendingPathComponent("\(take).\(name)").path
    let deadline = Date().addingTimeInterval(30)
    while !FileManager.default.fileExists(atPath: path) {
      if Date() >= deadline {
        throw CocoaError(.fileReadNoSuchFile, userInfo: [
          NSFilePathErrorKey: path,
          NSLocalizedDescriptionKey: "Recorder timed out waiting for \(take).\(name).",
        ])
      }
      Thread.sleep(forTimeInterval: 0.05)
    }
  }
}
