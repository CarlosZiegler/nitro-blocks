internal import NitroModules
internal import UIKit
internal import UniformTypeIdentifiers

final class HybridFintechClipboard: HybridFintechClipboardSpec {
  func copy(label: String, value: String) -> Bool {
    UIPasteboard.general.setItems(
      [[UTType.plainText.identifier: value]],
      options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(60)]
    )
    return true
  }
}
