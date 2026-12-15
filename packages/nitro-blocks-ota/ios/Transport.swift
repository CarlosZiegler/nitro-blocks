import Foundation

final class OtaTransport: NSObject, URLSessionDataDelegate, @unchecked Sendable {
  private let limit: Int
  private let output: FileHandle?
  private let isEnvelope: Bool
  private let progress: (@Sendable (Double) -> Void)?
  private var reportedPercent = 0
  private var result: Data = Data()
  private var size = 0
  private var status = 0
  private var failure: Error?
  private var continuation: CheckedContinuation<(Int, Data), Error>?

  private init(
    limit: Int, output: FileHandle?, isEnvelope: Bool, progress: (@Sendable (Double) -> Void)?
  ) {
    self.progress = progress
    self.limit = limit
    self.output = output
    self.isEnvelope = isEnvelope
  }

  static func get(
    _ url: URL, limit: Int, output: FileHandle? = nil, isEnvelope: Bool = false,
    progress: (@Sendable (Double) -> Void)? = nil
  ) async throws -> (Int, Data) {
    let transport = OtaTransport(limit: limit, output: output, isEnvelope: isEnvelope, progress: progress)
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForRequest = 15
    configuration.timeoutIntervalForResource = 60
    configuration.urlCache = nil
    configuration.httpCookieStorage = nil
    configuration.urlCredentialStorage = nil
    let session = URLSession(configuration: configuration, delegate: transport, delegateQueue: nil)
    var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
    if isEnvelope {
      request.setValue("application/json", forHTTPHeaderField: "Accept")
    }
    return try await withCheckedThrowingContinuation { continuation in
      transport.continuation = continuation
      session.dataTask(with: request).resume()
    }
  }

  func urlSession(
    _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }

  func urlSession(
    _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
  ) {
    guard let response = response as? HTTPURLResponse,
      response.statusCode == 200 || (isEnvelope && response.statusCode == 204),
      response.expectedContentLength <= limit,
      response.statusCode != 200 || !isEnvelope || response.mimeType == "application/json"
    else {
      failure = OtaFailure.http
      completionHandler(.cancel)
      return
    }
    status = response.statusCode
    completionHandler(.allow)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    guard failure == nil else { return }
    do {
      size += data.count
      guard size <= limit else { throw OtaFailure.http }
      if let output {
        try output.write(contentsOf: data)
        if let progress, limit > 0 {
          let percent = size * 100 / limit
          if percent > reportedPercent {
            reportedPercent = percent
            progress(Double(percent) / 100)
          }
        }
      } else {
        result.append(data)
      }
    } catch {
      failure = error
      dataTask.cancel()
    }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    if let error = failure ?? error {
      continuation?.resume(throwing: error)
    } else {
      continuation?.resume(returning: (status, result))
    }
    continuation = nil
    session.finishTasksAndInvalidate()
  }
}
