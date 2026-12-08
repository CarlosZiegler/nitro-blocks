import Foundation
import MetricKit

/// Receives MetricKit diagnostics (crashes, hangs, CPU and disk-write exceptions). The system
/// delivers them on a later launch; nothing is delivered on the simulator. No signal handler is
/// installed, so other crash reporters keep working.
final class ObserveMetricKitSubscriber: NSObject, MXMetricManagerSubscriber {
  private let client: ObserveClient

  init(client: ObserveClient) {
    self.client = client
  }

  /// Subscribes and processes the payloads delivered before this launch subscribed. Call off the main thread.
  func start() {
    MXMetricManager.shared.add(self)
    for payload in MXMetricManager.shared.pastDiagnosticPayloads {
      client.receiveDiagnostics(payload.jsonRepresentation())
    }
  }

  func didReceive(_ payloads: [MXDiagnosticPayload]) {
    for payload in payloads {
      client.receiveDiagnostics(payload.jsonRepresentation())
    }
  }
}
