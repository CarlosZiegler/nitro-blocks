import Foundation

/// What to do after an ingest response.
struct ObserveUploadOutcome: Equatable {
  /// Remove the sent events from the queue (accepted, or a poison batch).
  var removeBatch: Bool
  var failures: Int
  var batchLimit: Int
  /// Seconds to wait before the next upload, or nil to continue right away.
  var retryAfter: Double?
}

enum ObserveUploadPolicy {
  static let baseDelay: Double = 5
  static let maxDelay: Double = 30 * 60
  static let maxBatchEvents = 50
  static let maxBatchBytes = 60 * 1024
  /// The Cloud's `ingestLimits.maxCrashesPerBatch`.
  static let maxBatchCrashes = 10

  /// Exponential backoff from five seconds up to thirty minutes, with jitter over the upper half.
  static func backoff(failures: Int, random: Double) -> Double {
    let exponent = Double(min(max(failures - 1, 0), 20))
    let ceiling = min(baseDelay * pow(2, exponent), maxDelay)
    return ceiling / 2 + ceiling / 2 * min(max(random, 0), 1)
  }

  /// `status` is nil for a network error. `retryAfter` is the parsed Retry-After header.
  static func outcome(
    status: Int?, retryAfter: Double?, batchCount: Int, batchLimit: Int, failures: Int, random: Double
  ) -> ObserveUploadOutcome {
    switch status {
    case .some(200..<300):
      return ObserveUploadOutcome(
        removeBatch: true, failures: 0, batchLimit: min(maxBatchEvents, batchLimit * 2), retryAfter: nil
      )
    case 400:
      // The server refused the whole batch; retrying would fail forever.
      return ObserveUploadOutcome(removeBatch: true, failures: failures, batchLimit: batchLimit, retryAfter: nil)
    case 413:
      if batchCount <= 1 {
        return ObserveUploadOutcome(removeBatch: true, failures: failures, batchLimit: 1, retryAfter: nil)
      }
      return ObserveUploadOutcome(
        removeBatch: false, failures: failures, batchLimit: max(1, batchCount / 2), retryAfter: nil
      )
    case 401, 403:
      return ObserveUploadOutcome(
        removeBatch: false, failures: failures + 1, batchLimit: batchLimit, retryAfter: maxDelay
      )
    case 429:
      let delay = retryAfter.map { min(max($0, 1), maxDelay) } ?? backoff(failures: failures + 1, random: random)
      return ObserveUploadOutcome(removeBatch: false, failures: failures + 1, batchLimit: batchLimit, retryAfter: delay)
    default:
      return ObserveUploadOutcome(
        removeBatch: false, failures: failures + 1, batchLimit: batchLimit,
        retryAfter: backoff(failures: failures + 1, random: random)
      )
    }
  }

  /// Retry-After in delta seconds. HTTP dates fall back to the regular backoff.
  static func parseRetryAfter(_ value: String?) -> Double? {
    guard let value = value?.trimmingCharacters(in: .whitespaces), let seconds = Int(value), seconds >= 0
    else { return nil }
    return Double(seconds)
  }
}

struct ObserveResponse {
  let status: Int?
  let retryAfter: Double?
}

struct ObserveUpload {
  let awaitResponse: () -> ObserveResponse
  let cancel: () -> Void
}

/// Starts one batch without blocking and returns a handle that can be cancelled from another thread.
typealias ObserveTransport = (_ url: URL, _ ingestKey: String, _ body: Data) -> ObserveUpload

enum ObserveHTTP {
  private final class Delegate: NSObject, URLSessionTaskDelegate {
    func urlSession(
      _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
      newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
    ) {
      // The ingest key must never follow a redirect.
      completionHandler(nil)
    }
  }

  private static let session: URLSession = {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForRequest = 15
    configuration.timeoutIntervalForResource = 30
    configuration.urlCache = nil
    configuration.httpCookieStorage = nil
    configuration.urlCredentialStorage = nil
    configuration.waitsForConnectivity = false
    return URLSession(configuration: configuration, delegate: Delegate(), delegateQueue: nil)
  }()

  static func post(url: URL, ingestKey: String, body: Data) -> ObserveUpload {
    var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "content-type")
    request.setValue(ingestKey, forHTTPHeaderField: "x-nitro-ingest-key")
    request.httpBody = body
    let done = DispatchSemaphore(value: 0)
    let result = ResultBox()
    let task = session.dataTask(with: request) { _, response, error in
      if error == nil, let response = response as? HTTPURLResponse {
        result.value = ObserveResponse(
          status: response.statusCode,
          retryAfter: ObserveUploadPolicy.parseRetryAfter(response.value(forHTTPHeaderField: "retry-after"))
        )
      }
      done.signal()
    }
    task.resume()
    return ObserveUpload(awaitResponse: {
      done.wait()
      return result.value
    }, cancel: { task.cancel() })
  }

  private final class ResultBox: @unchecked Sendable {
    var value = ObserveResponse(status: nil, retryAfter: nil)
  }
}
