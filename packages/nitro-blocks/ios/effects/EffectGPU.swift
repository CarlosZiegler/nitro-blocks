internal import Foundation
internal import Metal

/// The Metal device, queue and one render pipeline per effect, shared by every effect view.
/// The shader library compiles once, on a background queue, the first time a view asks for it;
/// views draw as soon as it is ready, so the first mount never blocks the main thread.
final class EffectGPU {
  static let shared = EffectGPU()

  let device: MTLDevice?
  let queue: MTLCommandQueue?
  private var pipelines: [String: MTLRenderPipelineState] = [:]
  private(set) var finished = false
  private var compiling = false

  private init() {
    device = MTLCreateSystemDefaultDevice()
    queue = device?.makeCommandQueue()
  }

  /// Starts compilation on demand. The display link checks for the result on its next frame.
  func pipeline(for function: String) -> MTLRenderPipelineState? {
    if !finished { compile() }
    return pipelines[function]
  }

  private func compile() {
    guard !compiling, let device else { return }
    compiling = true
    DispatchQueue.global(qos: .userInitiated).async {
      var built: [String: MTLRenderPipelineState] = [:]
      if let library = try? device.makeLibrary(source: EffectShaders.source, options: nil),
        let vertex = library.makeFunction(name: "effect_vertex")
      {
        for name in EffectShaders.functions {
          guard let fragment = library.makeFunction(name: name) else { continue }
          let descriptor = MTLRenderPipelineDescriptor()
          descriptor.vertexFunction = vertex
          descriptor.fragmentFunction = fragment
          descriptor.colorAttachments[0].pixelFormat = .bgra8Unorm
          built[name] = try? device.makeRenderPipelineState(descriptor: descriptor)
        }
      }
      DispatchQueue.main.async {
        self.pipelines = built
        self.finished = true
      }
    }
  }
}
