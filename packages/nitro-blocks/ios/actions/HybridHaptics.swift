internal import NitroModules
internal import UIKit

final class HybridHaptics: HybridHapticsSpec {
  private var generators: [String: UIImpactFeedbackGenerator] = [:]
  private lazy var selectionGenerator = UISelectionFeedbackGenerator()
  private lazy var notificationGenerator = UINotificationFeedbackGenerator()

  func impact(style: String) throws {
    let generator = generators[style] ?? {
      let feedback: UIImpactFeedbackGenerator.FeedbackStyle = switch style {
      case "medium": .medium
      case "heavy": .heavy
      default: .light
      }
      let created = UIImpactFeedbackGenerator(style: feedback)
      generators[style] = created
      return created
    }()
    generator.impactOccurred()
    // Keeps the engine warm for a press that follows soon after.
    generator.prepare()
  }

  func selection() throws {
    selectionGenerator.selectionChanged()
    selectionGenerator.prepare()
  }

  func notify(type: String) throws {
    let feedback: UINotificationFeedbackGenerator.FeedbackType = switch type {
    case "warning": .warning
    case "error": .error
    default: .success
    }
    notificationGenerator.notificationOccurred(feedback)
  }
}
