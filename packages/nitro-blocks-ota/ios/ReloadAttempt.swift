import Foundation

/// Main-thread ownership of an armed reload, independent of the optional screenshot.
struct ReloadAttempt {
  private var pending: UUID?

  mutating func arm(_ service: OtaService) -> UUID? {
    guard pending == nil, service.prepareReload() else { return nil }
    let id = UUID()
    pending = id
    return id
  }

  mutating func bundleSelected() -> Bool {
    guard pending != nil else { return false }
    pending = nil
    return true
  }

  mutating func expire(_ id: UUID, service: OtaService) -> Bool {
    guard pending == id else { return false }
    pending = nil
    _ = service.cancelReload()
    return true
  }
}
