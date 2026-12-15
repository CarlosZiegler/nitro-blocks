internal import Foundation
internal import NitroModules

final class HybridWindowLayout: HybridWindowLayoutSpec {
  func getState() throws -> NativeWindowState {
    onMain { WindowMonitor.shared.currentState() }
  }

  func observeState(onChange: any Callback<NativeWindowState, Void>) throws -> any Callback<(), Void> {
    let stop = onMain {
      WindowMonitor.shared.observeState { state in onChange.callAndForget(state) }
    }
    return .native { onMain(stop) }
  }

  func getHingeAngle() throws -> HingeAngleReading? {
    onMain { WindowMonitor.shared.currentAngle() }
  }

  func observeHingeAngle(onChange: any Callback<HingeAngleReading, Void>) throws -> any Callback<(), Void> {
    let stop = onMain {
      WindowMonitor.shared.observeAngle { reading in onChange.callAndForget(reading) }
    }
    return .native { onMain(stop) }
  }
}

private func onMain<Value>(_ action: () -> Value) -> Value {
  Thread.isMainThread ? action() : DispatchQueue.main.sync(execute: action)
}
