internal import NitroModules
internal import UIKit

/// Test support for mounted sheets. The release build has no synthetic input path.
final class HybridPersistentSheetProbe: HybridPersistentSheetProbeSpec {
  func sample(label: String) throws -> PersistentSheetSample? {
    #if DEBUG
    guard let sheet = Self.sheet(label) else { return nil }
    return PersistentSheetSample(height: Double(sheet.height), index: Double(sheet.index), moving: sheet.isMoving)
    #else
    return nil
    #endif
  }

  func drag(label: String, offsets: [Double], velocity: Double, fromList: Bool) throws -> Bool {
    #if DEBUG
    guard let sheet = Self.sheet(label) else { return false }
    let scroll = fromList ? sheet.firstVerticalScroll() : nil
    if fromList && scroll == nil { return false }
    sheet.beginDrag(scroll: scroll)
    var previous: CGFloat = 0
    for offset in offsets.map({ CGFloat($0) }) {
      // A scroll view under the finger follows it too; the sheet decides whether to hold it.
      if let scroll {
        let top = PersistentSheetView.topOffset(scroll)
        let bottom = max(top, scroll.contentSize.height + scroll.adjustedContentInset.bottom - scroll.bounds.height)
        scroll.contentOffset.y = min(max(scroll.contentOffset.y - (offset - previous), top), bottom)
      }
      previous = offset
      sheet.moveDrag(to: offset)
    }
    sheet.endDrag(velocity: -CGFloat(velocity))
    return true
    #else
    return false
    #endif
  }

  func listOffset(label: String) throws -> Double {
    #if DEBUG
    guard let scroll = Self.sheet(label)?.firstVerticalScroll() else { return 0 }
    return Double(scroll.contentOffset.y - PersistentSheetView.topOffset(scroll))
    #else
    return 0
    #endif
  }

  func setListOffset(label: String, offset: Double) throws {
    #if DEBUG
    guard let scroll = Self.sheet(label)?.firstVerticalScroll() else { return }
    scroll.contentOffset.y = PersistentSheetView.topOffset(scroll) + CGFloat(offset)
    #endif
  }

  func follower(label: String, effect: String) throws -> SheetFollowerSample? {
    #if DEBUG
    guard let sheet = Self.sheet(label), let root = sheet.window,
      let follower = Self.first(in: root, where: { ($0 as? SheetFollowerView)?.sheet === sheet && ($0 as? SheetFollowerView)?.effect.stringValue == effect }) as? SheetFollowerView
    else { return nil }
    return SheetFollowerSample(
      translation: Double(follower.layer.transform.m42),
      opacity: Double(follower.alpha),
      interactive: follower.isUserInteractionEnabled)
    #else
    return nil
    #endif
  }

  func passesThrough(label: String, above: Double) throws -> Bool {
    #if DEBUG
    guard let sheet = Self.sheet(label), let window = sheet.window else { return false }
    let edge = sheet.convert(CGPoint(x: sheet.bounds.midX, y: 0), to: window)
    let hit = window.hitTest(CGPoint(x: edge.x, y: edge.y - CGFloat(above)), with: nil)
    return hit.map { !$0.isDescendant(of: sheet) } ?? false
    #else
    return false
    #endif
  }

  func escape(label: String) throws -> Bool {
    #if DEBUG
    return Self.sheet(label)?.accessibilityPerformEscape() ?? false
    #else
    return false
    #endif
  }

  func adjustHandle(label: String, action: String) throws -> Bool {
    #if DEBUG
    guard let sheet = Self.sheet(label),
      let handle = Self.first(in: sheet, where: { $0 is SheetHandleView }) as? SheetHandleView
    else { return false }
    let before = sheet.index
    switch action {
    case "increment": handle.accessibilityIncrement()
    case "decrement": handle.accessibilityDecrement()
    case "activate": return handle.accessibilityActivate()
    default: return false
    }
    return sheet.index != before
    #else
    return false
    #endif
  }

  func tapScrim(label: String) throws -> Bool {
    #if DEBUG
    guard let sheet = Self.sheet(label), let root = sheet.window,
      let scrim = Self.first(in: root, where: { ($0 as? SheetFollowerView)?.sheet === sheet && ($0 as? SheetFollowerView)?.effect == .scrim }) as? SheetFollowerView
    else { return false }
    return scrim.probeTap()
    #else
    return false
    #endif
  }

  #if DEBUG
  private static func sheet(_ label: String) -> PersistentSheetView? {
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
    for window in windows {
      if let sheet = first(in: window, where: { ($0 as? PersistentSheetView)?.accessibilityLabel == label }) {
        return sheet as? PersistentSheetView
      }
    }
    return nil
  }

  private static func first(in root: UIView, where matches: (UIView) -> Bool) -> UIView? {
    var queue = [root]
    while !queue.isEmpty {
      let view = queue.removeFirst()
      if matches(view) { return view }
      queue.append(contentsOf: view.subviews)
    }
    return nil
  }
  #endif
}
